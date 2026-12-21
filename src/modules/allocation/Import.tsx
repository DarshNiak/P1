// Smartsheet import wizard (PRD ALC-04, ALC-05) and import history with undo.
import { useMemo, useState } from 'preact/hooks';
import { formatDate } from '../../core/dates';
import { ulid } from '../../core/ids';
import { parseDelimited } from '../../core/import/delimited';
import {
  CONNECTOR, connectorConfigId, guessMapping, importChanges, normName, parseRows, planImport, toTable, undoImportChanges,
  type ImportPlan, type RawTable,
} from '../../core/import/smartsheet';
import { readXlsx, type Sheet } from '../../core/import/xlsx';
import { PROJECT_KIND_LABELS, type ImportBatch, type ImportMapping, type ProjectKind } from '../../core/model/types';
import { importBatches, memberById, projectName } from '../../app/data';
import { pickFile } from '../../app/files';
import { go } from '../../app/router';
import { app, members, run, settings } from '../../app/state';
import { Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area, Check, Seg, Select } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { toast } from '../../ui/toast';
import { rangeText, valueText } from './bits';

type Step = 'source' | 'map' | 'names' | 'preview' | 'done';

async function readFile(f: File): Promise<Sheet[]> {
  const buf = new Uint8Array(await f.arrayBuffer());
  if (buf[0] === 0x50 && buf[1] === 0x4b) return readXlsx(buf);
  if (/\.xls$/i.test(f.name)) throw new Error('Old .xls files are not supported: in Smartsheet use "Export to Microsoft Excel" (.xlsx), or save as .xlsx or .csv.');
  return [{ name: f.name, rows: parseDelimited(new TextDecoder().decode(buf)) }];
}

export function ImportWizard() {
  const s = settings();
  const config = app.repo.find('connectorConfig', connectorConfigId());
  const [step, setStep] = useState<Step>('source');
  const [fileName, setFileName] = useState<string | undefined>();
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [paste, setPaste] = useState('');
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState(true);
  const [kinds, setKinds] = useState<Record<string, ProjectKind>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportBatch | null>(null);

  const table: RawTable | null = useMemo(() => (sheets[sheetIdx] ? toTable(sheets[sheetIdx].name, sheets[sheetIdx].rows) : null), [sheets, sheetIdx]);
  const parsed = useMemo(() => (table && mapping ? parseRows(table, mapping, s.weekStart) : null), [table, mapping]);
  const team = members({ withMe: true }).concat(members({ withMe: true, archived: true }));
  const plan: ImportPlan | null = parsed ? planImport({ rows: parsed.rows, members: team, projects: app.repo.list('project'), allocations: app.repo.list('allocation'), names, ignoredNames: config?.ignoredNames ?? [] }) : null;

  const load = (list: Sheet[], name?: string) => {
    const tables = list.map(x => toTable(x.name, x.rows));
    const best = tables.reduce((bi, t, i) => (t && (!tables[bi] || t.rows.length > tables[bi]!.rows.length) ? i : bi), 0);
    if (!tables[best]) { setErr('No table found: the file needs a header row (names of the columns) and rows below it.'); return; }
    setSheets(list); setSheetIdx(best); setFileName(name); setErr('');
    setMapping(guessMapping(tables[best]!, s.weekStart, config?.mapping));
    setStep('map');
  };
  const choose = async () => {
    const f = await pickFile();
    if (!f) return;
    try { setBusy(true); load(await readFile(f), f.name); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const usePaste = () => { const rows = parseDelimited(paste); rows.length < 2 ? setErr('Paste the header row and at least one row.') : load([{ name: 'Pasted cells', rows }], 'Pasted cells'); };
  const pickSheet = (i: number) => { setSheetIdx(i); const t = toTable(sheets[i].name, sheets[i].rows); if (t) setMapping(guessMapping(t, s.weekStart, config?.mapping)); };

  const apply = async () => {
    if (!plan || !table || !mapping) return;
    setBusy(true);
    const batchId = ulid();
    const plan2: ImportPlan = { ...plan, newProjects: plan.newProjects.map(p => ({ ...p, kind: kinds[p.key] ?? p.kind })) };
    const aliasNames = remember ? Object.entries(names).filter(([, v]) => v !== 'ignore') : [];
    const aliases = aliasNames.flatMap(([n, id]) => {
      const member = app.repo.find('member', id);
      const original = parsed!.rows.find(r => normName(r.name) === n)?.name;
      return member && original ? [{ member, alias: original }] : [];
    });
    const ignored = remember ? Object.entries(names).filter(([, v]) => v === 'ignore').map(([n]) => parsed!.rows.find(r => normName(r.name) === n)?.name ?? n) : [];
    const res = await run('Imported allocation', async () => {
      const { changes } = importChanges({ plan: plan2, batchId, newId: ulid, fileName, rows: table.rows.length, now: new Date().toISOString(), aliases });
      changes.push({ id: connectorConfigId(), type: 'connectorConfig', next: { connector: CONNECTOR, mapping, ignoredNames: [...new Set([...(config?.ignoredNames ?? []), ...ignored])] } });
      await app.cmd.apply('Imported allocation', changes, { src: `import:${batchId}` });
      return app.repo.find('importBatch', batchId)!;
    });
    setBusy(false);
    if (res.ok) { setResult(res.value); setStep('done'); }
  };

  const H = table?.headers ?? [];
  const col = (label: string, key: keyof ImportMapping, optional = true) => (
    <Select label={label} value={(mapping?.[key] as string) ?? ''} set={v => setMapping({ ...mapping!, [key]: v || undefined })}
      options={[...(optional ? [{ value: '', label: '—' }] : []), ...H.map(h => ({ value: h, label: h }))]} />
  );
  const steps: Step[] = ['source', 'map', ...(plan?.unknown.length || Object.keys(names).length ? ['names' as Step] : []), 'preview'];

  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>Import Smartsheet</h1>
        <p class="muted small">{step === 'source' ? 'The file is read on this device only.' : fileName ?? ''}</p></div></div>
      {step !== 'done' && <div class="steps" aria-hidden="true">{steps.map(x => <span key={x} class={x === step ? 'on' : ''} />)}</div>}
      {err && <div class="errors" role="alert">{err}</div>}

      {step === 'source' && (
        <>
          <Card title="From a file">
            <p class="muted small" style={{ margin: 0 }}>In Smartsheet: File → Export → Export to Microsoft Excel. A .csv works too.</p>
            <div><button class="btn primary" disabled={busy} onClick={choose}><Icon name="upload" />Choose file</button></div>
          </Card>
          <Card title="Or paste cells">
            <Area label="Copy the cells in Smartsheet (with the header row) and paste here" rows={6} value={paste} set={setPaste} maxLength={2_000_000} placeholder={'Resource Name\tProject\tStart\tEnd\tAllocation %\n…'} />
            <div><button class="btn" disabled={!paste.trim()} onClick={usePaste}>Use pasted cells</button></div>
          </Card>
          <p class="faint small">Two layouts work: one row per person and project with start, end and % (or hours); or one column per week or month with the % or hours in it.</p>
        </>
      )}

      {step === 'map' && table && mapping && (
        <>
          {sheets.length > 1 && <Select label="Sheet" value={String(sheetIdx)} set={v => pickSheet(Number(v))} options={sheets.map((x, i) => ({ value: String(i), label: x.name }))} />}
          <Card title="Columns">
            <div class="form">
              <div class="field"><span class="label">Layout</span>
                <Seg label="Layout" block value={mapping.layout} set={v => setMapping({ ...mapping, layout: v })} options={[{ value: 'range', label: 'Start / end dates' }, { value: 'weeks', label: 'A column per week or month' }]} /></div>
              <div class="row2">{col('Person', 'member', false)}{col('Project', 'project', false)}</div>
              {mapping.layout === 'range' ? (
                <>
                  <div class="row2">{col('Start date', 'start')}{col('End date', 'end')}</div>
                  <div class="row2">{col('% allocation', 'percent')}{col('Hours per week', 'hours')}</div>
                </>
              ) : (
                <div class="field"><span class="label">The numbers under the dates are</span>
                  <Seg label="Values" block value={mapping.weekValue ?? 'percent'} set={v => setMapping({ ...mapping, weekValue: v })} options={[{ value: 'percent', label: '% of time' }, { value: 'hours', label: 'Hours' }]} /></div>
              )}
              <div class="row2">{col('Status (optional)', 'status')}{col('Client (optional)', 'client')}</div>
              <div class="row2">{col('Project code (optional)', 'code')}{col('Role (optional)', 'role')}</div>
              <div class="field"><span class="label">Dates are written</span>
                <Seg label="Date order" block value={mapping.dateOrder} set={v => setMapping({ ...mapping, dateOrder: v })} options={[{ value: 'DMY', label: 'day/month (31/01)' }, { value: 'MDY', label: 'month/day (01/31)' }]} /></div>
            </div>
          </Card>
          {parsed && (
            <Card title={`${parsed.rows.length} allocation${parsed.rows.length === 1 ? '' : 's'} read`}>
              {parsed.rows.length > 0 && (
                <div class="table-wrap"><table class="table preview-table">
                  <thead><tr><th>Person</th><th>Project</th><th>From</th><th>To</th><th>%/h</th></tr></thead>
                  <tbody>{parsed.rows.slice(0, 8).map((r, i) => (
                    <tr key={i}><td>{r.name}</td><td>{r.project}</td><td>{formatDate(r.start)}</td><td>{formatDate(r.end)}</td><td>{r.percent !== undefined ? `${r.percent}%` : `${r.hours} h`}{r.tentative ? ' ?' : ''}</td></tr>
                  ))}</tbody>
                </table></div>
              )}
              {parsed.rows.length > 8 && <p class="faint xs" style={{ margin: 0 }}>…and {parsed.rows.length - 8} more</p>}
              {parsed.problems.length > 0 && (
                <div class="notice warn small" style={{ display: 'block' }}><strong>{parsed.problems.length} row{parsed.problems.length === 1 ? '' : 's'} skipped:</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{parsed.problems.slice(0, 6).map(p => <li key={p.line}>Row {p.line}: {p.text}</li>)}</ul></div>
              )}
            </Card>
          )}
          <div class="actions"><button class="btn" onClick={() => setStep('source')}>Back</button><span class="spacer" />
            <button class="btn primary" disabled={!parsed?.rows.length} onClick={() => setStep(plan?.unknown.length ? 'names' : 'preview')}>Next</button></div>
        </>
      )}

      {step === 'names' && plan && parsed && (
        <>
          <Card title="Who is who?">
            <p class="muted small" style={{ margin: 0 }}>These names do not match anyone in your team. Pick the person, or ignore people from other teams.</p>
            {[...new Map([...plan.unknown.map(u => [normName(u.name), u.name] as const), ...Object.keys(names).map(n => [n, parsed.rows.find(r => normName(r.name) === n)?.name ?? n] as const)]).entries()].map(([n, name]) => (
              <Select key={n} label={`${name} (${parsed.rows.filter(r => normName(r.name) === n).length} rows)`} value={names[n] ?? ''}
                set={v => { const x = { ...names }; if (v) x[n] = v; else delete x[n]; setNames(x); }}
                options={[{ value: '', label: 'Choose…' }, { value: 'ignore', label: 'Ignore (not in my team)' }, ...members({ withMe: true }).map(m => ({ value: m.id, label: m.name }))]} />
            ))}
            <Check checked={remember} set={setRemember}>Remember these choices for the next import</Check>
          </Card>
          <div class="actions"><button class="btn" onClick={() => setStep('map')}>Back</button><span class="spacer" />
            <button class="btn primary" disabled={plan.unknown.length > 0} onClick={() => setStep('preview')}>{plan.unknown.length ? `${plan.unknown.length} left` : 'Next'}</button></div>
        </>
      )}

      {step === 'preview' && plan && (
        <>
          <Card title="What changes">
            <div class="chips">
              <Chip kind="ok">{plan.totals.added} new</Chip><Chip kind="info">{plan.totals.changed} changed</Chip>
              <Chip kind="risk">{plan.totals.removed} removed</Chip><Chip>{plan.totals.unchanged} unchanged</Chip>
              {plan.ignoredRows > 0 && <Chip>{plan.ignoredRows} {plan.ignoredRows === 1 ? "row" : "rows"} ignored</Chip>}
            </div>
            {plan.window && <p class="muted small" style={{ margin: 0 }}>The file covers {rangeText(plan.window.from, plan.window.to)}. Smartsheet allocations of these people in that period are replaced; earlier ones and your own entries stay.</p>}
            {plan.perMember.map(d => (
              <div key={d.memberId}>
                <div class="t" style={{ fontWeight: 650, marginTop: 8 }}>{memberById(d.memberId)?.name}</div>
                <ul style={{ margin: 0, paddingLeft: 18 }} class="small">
                  {d.added.map((l, i) => <li key={'a' + i} class="diff-add">+ {plan.newProjects.find(p => p.key === l.projectKey)?.name ?? projectName(l.projectKey)} · {rangeText(l.start, l.end)} · {valueText(l)}{l.confidence === 'tentative' ? ' (tentative)' : ''}</li>)}
                  {d.removed.map((l, i) => <li key={'r' + i} class="diff-del">− {projectName(l.projectKey)} · {rangeText(l.start, l.end)} · {valueText(l)}</li>)}
                  {!d.added.length && !d.removed.length && <li class="faint">no change</li>}
                </ul>
              </div>
            ))}
          </Card>
          {plan.newProjects.length > 0 && (
            <Card title={`${plan.newProjects.length} new project${plan.newProjects.length === 1 ? '' : 's'}`}>
              {plan.newProjects.map(p => (
                <Select key={p.key} label={p.name + (p.client ? ` (${p.client})` : '')} value={kinds[p.key] ?? p.kind} set={v => setKinds({ ...kinds, [p.key]: v as ProjectKind })}
                  options={(Object.keys(PROJECT_KIND_LABELS) as ProjectKind[]).map(k => ({ value: k, label: PROJECT_KIND_LABELS[k] }))} />
              ))}
            </Card>
          )}
          <div class="actions"><button class="btn" onClick={() => setStep(Object.keys(names).length ? 'names' : 'map')}>Back</button><span class="spacer" />
            <button class="btn primary" disabled={busy || (!plan.proposed.length && !plan.replace.length)} onClick={apply}>
              {!plan.proposed.length && !plan.replace.length ? 'Nothing to change' : 'Apply import'}</button></div>
        </>
      )}

      {step === 'done' && result && (
        <Card title="Imported">
          <p style={{ margin: 0 }}>{result.diff.added} new, {result.diff.changed} changed, {result.diff.removed} removed, {result.diff.unchanged} unchanged.</p>
          <div class="actions"><a class="btn primary" href="#/allocation">Open the grid</a><button class="btn" onClick={() => undoBatch(result, () => go('/allocation/import'))}><Icon name="undo" />Undo this import</button></div>
        </Card>
      )}
    </div>
  );
}

async function undoBatch(b: ImportBatch, then?: () => void) {
  if (!await confirmDialog({ title: 'Undo this import?', confirm: 'Undo import', body: <p>The allocation goes back to how it was before this import.</p> })) return;
  try {
    const changes = undoImportChanges(b, { batches: app.repo.list('importBatch'), allocations: app.repo.list('allocation') }, new Date().toISOString());
    const res = await run('Import undone', () => app.cmd.apply('Undid import', changes));
    if (res.ok) then?.();
  } catch (e) { toast(e instanceof Error ? e.message : String(e), { kind: 'error' }); }
}

export function ImportHistory() {
  const list = importBatches();
  const latest = list.find(b => !b.undoneAt);
  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>Imports</h1><p class="muted small">Every Smartsheet import, newest first. The latest can be undone.</p></div>
        <div class="actions"><a class="btn primary" href="#/allocation/import/new"><Icon name="upload" />New import</a></div></div>
      <Card>
        {list.length === 0 ? <Empty icon="upload" title="No imports yet" action={<a class="btn primary" href="#/allocation/import/new">Import Smartsheet</a>} /> : (
          <ul class="list">{list.map(b => (
            <li key={b.id} class="item">
              <div class="grow">
                <div class="t">{b.fileName ?? 'Import'}{b.undoneAt && <span class="muted"> · undone</span>}</div>
                <div class="s">{formatDate(b.at.slice(0, 10))} {b.at.slice(11, 16)} · {b.rows} rows · {b.diff.added} new, {b.diff.changed} changed, {b.diff.removed} removed{b.window.from ? ` · ${rangeText(b.window.from, b.window.to)}` : ''}</div>
              </div>
              {b === latest && <button class="btn sm" onClick={() => undoBatch(b)}><Icon name="undo" />Undo</button>}
            </li>
          ))}</ul>
        )}
      </Card>
    </div>
  );
}
