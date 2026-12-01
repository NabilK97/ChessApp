import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';
import './style.css';
import { h, clear } from './dom';
import { mountReview } from './views/review';
import { mountPlay } from './views/play';
import { mountPuzzles } from './views/puzzles';
import { mountAnalyse } from './views/analyse';
import { settings, saveSettings, clearMistakes, allMistakes } from './store';
import { fetchUserRating } from './lichess';

const app = document.getElementById('app')!;
const views: Record<string, (el: HTMLElement) => void> = { review: mountReview, play: mountPlay, puzzles: mountPuzzles, analyse: mountAnalyse, settings: mountSettings };

function show(tab: string) {
  document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const el = h('section', {});
  clear(app).append(el);
  views[tab](el);
  location.hash = tab;
}

document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.tab!)));
window.addEventListener('nav', e => show((e as CustomEvent).detail));
show(views[location.hash.slice(1)] ? location.hash.slice(1) : settings.lichessUser ? 'review' : 'settings');

function mountSettings(el: HTMLElement) {
  const user = h('input', { value: settings.lichessUser, placeholder: 'e.g. DrNykterstein' });
  const rating = h('input', { type: 'number', value: String(settings.rating), min: 600, max: 2800, step: 50 });
  const token = h('input', { type: 'password', value: settings.lichessToken, placeholder: 'optional' });
  const key = h('input', { type: 'password', value: settings.anthropicKey, placeholder: 'sk-ant-… (optional)' });
  const msg = h('p', { class: 'muted' });
  const save = async () => {
    settings.lichessUser = user.value.trim();
    settings.rating = +rating.value || 1650;
    settings.lichessToken = token.value.trim();
    settings.anthropicKey = key.value.trim();
    saveSettings();
    msg.textContent = 'Saved.';
    if (settings.lichessUser) {
      const r = await fetchUserRating(settings.lichessUser).catch(() => undefined);
      if (r) msg.textContent = `Saved. Your Lichess rapid/blitz rating is ${r}. Set "My rating" to match if you like.`;
    }
  };
  clear(el).append(
    h('div', { class: 'settings' },
      h('h2', {}, 'Settings'),
      h('label', {}, 'Lichess username', user),
      h('label', {}, 'My rating (used for the coach and the bot)', rating),
      h('label', {}, 'Lichess API token ', h('a', { href: 'https://lichess.org/account/oauth/token/create?scopes[]=puzzle:read&description=Chess+Coach', target: '_blank' }, '(create one)'), token),
      h('p', { class: 'small muted' }, 'Recommended. Lichess now requires a login for the opening explorer, which the bot uses to play real human opening moves at your level. With the puzzle:read scope, puzzles also skip ones you have already seen. Stored only in this browser.'),
      h('label', {}, 'Anthropic API key for the Claude coach ', h('a', { href: 'https://platform.claude.com/settings/keys', target: '_blank' }, '(get one)'), key),
      h('p', { class: 'small muted' }, 'Optional. Stored only in this browser and sent only to the Anthropic API when you ask the coach (\u201cExplain this\u201d on a mistake, or \u201cTalk me through it\u201d under Explain this position). Without it you still get the automatic engine and positional explanations.'),
      h('button', { class: 'primary', onclick: save }, 'Save'),
      msg,
      h('hr'),
      h('p', { class: 'muted' }, `${allMistakes().length} saved positions from your games.`),
      h('button', { onclick: () => { if (confirm('Delete all saved mistakes?')) { clearMistakes(); show('settings'); } } }, 'Clear saved mistakes'),
    ),
  );
}
