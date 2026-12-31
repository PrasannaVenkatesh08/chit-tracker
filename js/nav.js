// The side menu: Home, then two groups (Expenses, Chit Fund) that fold open, then Settings.
// A page is identified by a key: the route name ('chits', 'months', ...) or 'spending/<sub page>' for the Expenses pages.
import { h } from './dom.js';
import { inboxOf } from './spending.js';

export const SPENDING_PAGES = ['overview', 'daily', 'groups', 'messages', 'save'];

/** '#/spending/daily' -> 'spending/daily', '#/spending' -> 'spending/overview', '#/chits' -> 'chits'. */
export function pageKey(route, sub) {
  if (route !== 'spending') return route;
  return `spending/${SPENDING_PAGES.includes(sub) ? sub : 'overview'}`;
}

// [link, label, keys that count as "here", icon]. A single chit's page belongs to the Chit List.
const GROUPS = [
  { id: 'spending', label: 'Expenses', icon: 'ico-spend', pages: [
    ['#/spending', 'Overview', ['spending/overview'], 'ico-chart'],
    ['#/spending/daily', 'Daily List', ['spending/daily'], 'ico-list'],
    ['#/spending/groups', 'Groups & Targets', ['spending/groups'], 'ico-target'],
    ['#/spending/messages', 'Messages', ['spending/messages'], 'ico-msg'],
    ['#/spending/save', 'Savings Tips', ['spending/save'], 'ico-save'],
  ] },
  { id: 'chit', label: 'Chit Fund', icon: 'ico-wallet', pages: [
    ['#/chits', 'Chit List', ['chits', 'chit'], 'ico-list'],
    ['#/expenses', 'Chit Payments', ['expenses'], 'ico-chart'],
    ['#/months', 'Month Report', ['months'], 'ico-cal'],
  ] },
];

const groupOf = (key) => GROUPS.find((g) => g.pages.some(([, , keys]) => keys.includes(key)));
const unfolded = { spending: true, chit: true };   // which groups are open in the menu

/** Arriving on a page of a group unfolds that group. */
export function revealGroupOf(key) {
  const group = groupOf(key);
  if (group) unfolded[group.id] = true;
}

const navLink = (href, label, current, ...extra) =>
  h('a', { href, class: 'nav-item', 'aria-current': current ? 'page' : null }, ...extra, h('span', {}, label));

const icon = (name) => h('i', { class: `ico ${name}` });

export function sideNav(key, db) {
  const waiting = inboxOf(db).length;
  const group = (g) => h('details', { class: 'nav-group', open: unfolded[g.id], ontoggle: (e) => { unfolded[g.id] = e.target.open; } },
    h('summary', { class: 'nav-item' }, icon(g.icon), h('span', {}, g.label)),
    h('div', { class: 'nav-sub' }, g.pages.map(([href, label, keys, ico]) =>
      navLink(href, href === '#/spending/messages' && waiting ? `${label} (${waiting})` : label, keys.includes(key), icon(ico)))));
  return h('nav', { id: 'sidenav', class: 'sidenav', 'aria-label': 'Main' },
    navLink('#/', 'Home', !groupOf(key) && key !== 'settings', icon('ico-home')),
    GROUPS.map(group),
    navLink('#/settings', 'Settings & sync', key === 'settings', icon('ico-gear')));
}
