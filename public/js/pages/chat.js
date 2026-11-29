import { api } from '../api.js';
import { h, mount, icon, avatar, emptyState, memberNo, errorToast, timeAgo, presence, relativeDay } from '../ui.js';

const POLL_MS = 4000;
const THREADS_MS = 15000;
const timeFmt = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
const localDate = (iso) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

export async function render(root, ctx) {
  const openId = ctx.params.id ? Number(ctx.params.id) : null;
  let threads = (await api('/chat/threads')).threads;
  let alive = true;
  const timers = [];

  const layout = h('div', { class: `chat-layout${openId ? ' has-open' : ''}` });
  const listCard = h('div', { class: 'card thread-list-card' });
  const convCard = h('div', { class: 'card conv-card' });
  layout.append(listCard, convCard);

  function renderThreads() {
    listCard.replaceChildren(
      h('div', { style: { padding: '8px 10px 10px' } }, h('h2', {}, 'Sohbetler')),
      ...(threads.length ? threads.map((t) => {
        const pres = presence(t.last_seen_at);
        return h('a', { class: `thread-row${t.user.id === openId ? ' active' : ''}${t.unread ? ' unread' : ''}`, href: `#/sohbet?id=${t.user.id}` },
          h('span', { class: `av-wrap${pres.online ? ' online' : ''}` }, avatar(t.user.name, t.user.id, 'md')),
          h('div', { class: 'info' },
            h('div', { class: 'top' }, h('span', { class: 'name' }, t.user.name), t.last ? h('span', { class: 'time' }, timeAgo(t.last.created_at)) : null),
            h('div', { class: 'last' }, t.last ? `${t.last.mine ? 'Sen: ' : ''}${t.last.body}` : 'Sohbete başla 👋')),
          t.unread ? h('span', { class: 'unread-dot' }, t.unread > 99 ? '99+' : t.unread) : null);
      }) : [emptyState('users', 'Henüz arkadaşın yok', 'Sohbet etmek için önce arkadaş ekle.',
        h('a', { class: 'btn btn-primary btn-sm', href: '#/arkadaslar' }, icon('user-plus'), 'Arkadaş ekle'))]));
  }

  async function refreshThreads() {
    try {
      threads = (await api('/chat/threads')).threads;
      if (alive) renderThreads();
    } catch { /* sessiz */ }
  }

  // ── Konuşma ──
  let messages = [];
  let readUpTo = null;
  let hasMore = false;
  let friend = null;
  const body = h('div', { class: 'conv-body', 'aria-live': 'polite' });
  const head = h('div', { class: 'conv-head' });
  const input = h('textarea', { rows: '1', maxlength: '2000', placeholder: 'Mesaj yaz…', 'aria-label': 'Mesaj' });
  const sendBtn = h('button', { class: 'btn btn-primary', type: 'submit', 'aria-label': 'Gönder', title: 'Gönder' }, icon('send'));
  const form = h('form', { class: 'conv-input' }, input, sendBtn);

  const nearBottom = () => body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  const toBottom = () => { body.scrollTop = body.scrollHeight; };

  function renderHead() {
    const pres = presence(friend?.last_seen_at);
    head.replaceChildren(
      h('a', { class: 'btn btn-icon btn-ghost', href: '#/sohbet', 'aria-label': 'Sohbetlere dön', title: 'Sohbetler', style: { display: window.matchMedia('(max-width: 900px)').matches ? null : 'none' } }, icon('arrow-left')),
      h('a', { href: `#/arkadas?id=${friend.id}`, class: `av-wrap${pres.online ? ' online' : ''}` }, avatar(friend.name, friend.id, 'md')),
      h('div', { class: 'info' },
        h('a', { href: `#/arkadas?id=${friend.id}`, style: { color: 'inherit' } }, h('b', {}, friend.name)), ' ',
        h('span', { class: 'member-badge' }, memberNo(friend.member_no)),
        h('div', { class: `meta${pres.online ? ' on' : ''}` }, pres.text)),
      h('a', { class: 'btn btn-sm btn-ghost', href: `#/arkadas?id=${friend.id}` }, icon('user'), h('span', {}, 'Profil')));
  }

  function renderMessages({ keepPosition = false } = {}) {
    const stick = nearBottom();
    const prevHeight = body.scrollHeight;
    const prevTop = body.scrollTop;
    const nodes = [];
    if (hasMore) {
      nodes.push(h('button', { class: 'btn btn-sm btn-ghost', type: 'button', style: { alignSelf: 'center', marginBottom: '8px' }, onclick: loadOlder }, icon('chevron-up'), 'Önceki mesajlar'));
    }
    if (!messages.length) {
      nodes.push(h('div', { class: 'conv-empty' }, avatar(friend.name, friend.id, 'xl'), h('p', { style: { marginTop: '12px', fontWeight: 600, color: 'var(--text)' } }, friend.name),
        h('p', { class: 'small' }, 'Henüz mesaj yok. İlk mesajı sen gönder! 👋')));
    }
    let lastDay = null;
    let prev = null;
    for (const m of messages) {
      const day = localDate(m.created_at);
      if (day !== lastDay) {
        nodes.push(h('div', { class: 'day-sep' }, relativeDay(day)));
        lastDay = day;
        prev = null;
      }
      const cont = prev && prev.mine === m.mine && new Date(m.created_at) - new Date(prev.created_at) < 5 * 60_000;
      const read = m.mine && readUpTo != null && m.id <= readUpTo;
      nodes.push(h('div', { class: `bubble ${m.mine ? 'mine' : 'theirs'}${cont ? ' cont' : ''}` },
        m.body,
        h('div', { class: 'meta' }, timeFmt.format(new Date(m.created_at)),
          m.mine ? icon(read ? 'check-check' : 'check', { cls: read ? 'read' : '', label: read ? 'Okundu' : 'Gönderildi' }) : null)));
      prev = m;
    }
    body.replaceChildren(...nodes);
    if (keepPosition) body.scrollTop = prevTop + (body.scrollHeight - prevHeight);
    else if (stick) toBottom();
  }

  async function loadOlder() {
    try {
      const res = await api(`/chat/${openId}/messages?before=${messages[0]?.id || 0}`);
      messages = [...res.messages, ...messages];
      hasMore = res.has_more;
      renderMessages({ keepPosition: true });
    } catch (err) {
      errorToast(err);
    }
  }

  let polling = false;
  async function poll() {
    if (!alive || polling || document.visibilityState !== 'visible') return;
    polling = true;
    try {
      const after = messages.length ? messages[messages.length - 1].id : 0;
      const res = await api(`/chat/${openId}/messages${after ? `?after=${after}` : ''}`);
      if (!alive) return;
      const known = new Set(messages.map((m) => m.id));
      const fresh = res.messages.filter((m) => !known.has(m.id));
      const changedRead = res.read_up_to !== readUpTo;
      friend = res.friend;
      readUpTo = res.read_up_to;
      if (fresh.length || changedRead) {
        messages = [...messages, ...fresh];
        renderMessages();
      }
      renderHead();
      if (fresh.some((m) => !m.mine)) {
        ctx.refreshCounts();
        refreshThreads();
      }
    } catch { /* bağlantı sorunu: sonraki yoklamada tekrar dener */ } finally {
      polling = false;
    }
  }

  async function send(e) {
    e?.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    sendBtn.disabled = true;
    try {
      const res = await api(`/chat/${openId}/messages`, { method: 'POST', body: { body: text } });
      input.value = '';
      autosize();
      if (!messages.some((m) => m.id === res.message.id)) messages.push(res.message);
      renderMessages();
      toBottom();
      refreshThreads();
    } catch (err) {
      errorToast(err);
    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  }
  const autosize = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(140, input.scrollHeight + 2)}px`;
  };
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !window.matchMedia('(pointer: coarse)').matches) send(e);
  });
  form.addEventListener('submit', send);

  renderThreads();
  if (openId) {
    try {
      const res = await api(`/chat/${openId}/messages`);
      friend = res.friend;
      messages = res.messages;
      readUpTo = res.read_up_to;
      hasMore = res.has_more;
      const muted = h('div', { class: 'conv-input muted-bar' }, icon('lock'), h('span', {}, 'Mesaj gönderme özelliğin site yöneticisi tarafından kapatıldı. Gelen mesajları okuyabilirsin.'));
      convCard.replaceChildren(head, body, res.can_send === false ? muted : form);
      renderHead();
      renderMessages();
      ctx.refreshCounts();
      refreshThreads();
      timers.push(setInterval(poll, POLL_MS));
    } catch (err) {
      convCard.replaceChildren(emptyState('alert', 'Sohbet açılamadı', err.message, h('a', { class: 'btn', href: '#/sohbet' }, 'Sohbetlere dön')));
    }
  } else {
    convCard.replaceChildren(h('div', { class: 'conv-empty' },
      h('div', { class: 'empty-ico' }, icon('messages-square')),
      h('div', { class: 'empty-title' }, 'Bir sohbet seç'),
      h('p', { class: 'small' }, 'Soldaki listeden bir arkadaşına dokunarak mesajlaşmaya başla.')));
  }
  timers.push(setInterval(refreshThreads, THREADS_MS));

  mount(root,
    h('div', { class: 'page-head', style: openId ? { marginBottom: '12px' } : null },
      h('div', {}, h('h1', {}, 'Sohbet'), openId ? null : h('p', { class: 'muted' }, 'Arkadaşlarınla mesajlaş.'))),
    layout);
  if (openId) {
    toBottom();
    if (!window.matchMedia('(pointer: coarse)').matches) input.focus();
  }
  const onVisible = () => { if (document.visibilityState === 'visible' && openId) poll(); };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    alive = false;
    timers.forEach(clearInterval);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
