// Phone "More" page: every navigation item that is not in the bottom bar.
import { MoreNav } from '../../app/Nav';
import { app, undoLast } from '../../app/state';
import { Icon } from '../../ui/icons';

export function More() {
  return (
    <div class="page">
      <MoreNav />
      {app.cmd.canUndo.value && (
        <button class="btn" onClick={undoLast}><Icon name="undo" />Undo: {app.cmd.lastLabel.value}</button>
      )}
    </div>
  );
}
