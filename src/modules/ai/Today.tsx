// Today: AI suggestions waiting for review.
import { Card } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { exchanges, newSuggestions } from './Ai';

export function AiToday() {
  const waiting = newSuggestions();
  if (!waiting.length) return null;
  const x = exchanges().find(e => e.direction === 'import' && waiting.some(s => s.exchangeId === e.id));
  return (
    <Card title="AI Inbox">
      <a class="row" href={`#/ai/inbox/${x?.id ?? ''}`}><Icon name="bulb" /><div class="grow"><div class="t">{waiting.length} AI suggestion{waiting.length === 1 ? '' : 's'} to review</div><div class="s">Nothing changes until you accept it.</div></div></a>
    </Card>
  );
}
