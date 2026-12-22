// Projects master (PRD ALC-01): made by hand or by an import.
import { useState } from 'preact/hooks';
import { formatDate, todayISO } from '../../core/dates';
import { PROJECT_KIND_LABELS, type Project } from '../../core/model/types';
import { shortName } from '../../app/data';
import { app } from '../../app/state';
import { Card, Chip, Empty } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { ProjectForm } from './forms';

const KIND_CHIP = { billable: 'ok', internal: 'info', presales: 'accent', bench: 'bench' } as const;

export function ProjectsPage() {
  const [edit, setEdit] = useState<Project | 'new' | null>(null);
  const [closed, setClosed] = useState(false);
  const today = todayISO();
  const all = app.repo.list('project').sort((a, b) => a.name.localeCompare(b.name));
  const allocs = app.repo.list('allocation').filter(a => a.layer !== 'plan' && !a.scenarioId);
  const list = all.filter(p => closed ? p.status === 'closed' : p.status === 'active');
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Projects</h1><p class="muted small">Made by imports or by hand. The kind decides what counts as billable.</p></div>
        <div class="actions"><button class="btn primary" onClick={() => setEdit('new')}><Icon name="plus" />Add project</button></div>
      </div>
      <Card>
        {list.length === 0 ? <Empty icon="briefcase" title={closed ? 'No closed projects' : 'No projects yet'}>They appear when you import Smartsheet or add one.</Empty> : (
          <ul class="list">
            {list.map(p => {
              const now = [...new Set(allocs.filter(a => a.projectId === p.id && a.start <= today && a.end >= today).map(a => a.memberId))];
              const last = allocs.filter(a => a.projectId === p.id).map(a => a.end).sort().at(-1);
              return (
                <li key={p.id}><button class="row" style={{ width: '100%', background: 'none', border: 0, font: 'inherit', textAlign: 'left', color: 'inherit', cursor: 'pointer' }} onClick={() => setEdit(p)}>
                  <div class="grow">
                    <div class="t">{p.name}{p.client ? <span class="muted"> · {p.client}</span> : null}</div>
                    <div class="s">{now.length ? `Now: ${now.map(shortName).join(', ')}` : 'Nobody this week'}{last ? ` · allocated until ${formatDate(last, { year: false })}` : ''}</div>
                  </div>
                  <Chip kind={KIND_CHIP[p.kind]}>{PROJECT_KIND_LABELS[p.kind]}</Chip>
                  <Icon name="chevron-right" class="chev" />
                </button></li>
              );
            })}
          </ul>
        )}
      </Card>
      <div><button class="btn ghost sm" onClick={() => setClosed(!closed)}>{closed ? 'Show active' : 'Show closed'}</button></div>
      {edit && <ProjectForm project={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
