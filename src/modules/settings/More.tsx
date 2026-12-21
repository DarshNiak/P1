// Phone "More" page: every navigation item that is not in the bottom bar.
import { navItems } from '../index';
import { app, undoLast } from '../../app/state';
import { Icon } from '../../ui/icons';

export function More() {
  const items = navItems().filter(n => n.phone === 'more');
  return (
    <div class="page">
      <section class="card">
        <ul class="list">
          {items.map(n => (
            <li key={n.path}>
              <a class="row" href={`#${n.path}`}>
                <Icon name={n.icon} />
                <div class="grow"><div class="t">{n.label}</div></div>
                <Icon name="chevron-right" class="chev" />
              </a>
            </li>
          ))}
        </ul>
      </section>
      {app.cmd.canUndo.value && (
        <button class="btn" onClick={undoLast}><Icon name="undo" />Undo: {app.cmd.lastLabel.value}</button>
      )}
    </div>
  );
}
