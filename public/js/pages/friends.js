import { api } from '../api.js';
import {
  h, mount, icon, iconTile, avatar, emptyState, memberNo, fmt0, toast, errorToast, confirmDialog, todayStr, timeAgo, presence, relativeDay,
} from '../ui.js';

export function personAvatar(p, size = 'md', lastSeen) {
  return h('span', { class: `av-wrap${presence(lastSeen).online ? ' online' : ''}` }, avatar(p.name, p.id, size));
}

export async function render(root, ctx) {
  const [data, directory] = await Promise.all([api(`/friends?today=${todayStr()}`), api('/users')]);
  const me = data.me;

  const query = h('input', { placeholder: 'Üye no (#003) ya da e-posta', 'aria-label': 'Arkadaşın üye numarası ya da e-postası', autocomplete: 'off', maxlength: '120' });
  const sendBtn = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('user-plus'), 'İstek gönder');
  const addForm = h('form', { class: 'row', style: { gap: '8px' } }, h('div', { class: 'input-icon', style: { flex: '1 1 220px' } }, icon('search'), query), sendBtn);
  addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!query.value.trim()) return query.focus();
    sendBtn.disabled = true;
    try {
      const res = await api('/friends/requests', { method: 'POST', body: { query: query.value } });
      toast(res.status === 'accepted' ? `${res.user.name} ile artık arkadaşsınız 🎉` : `${res.user.name} kişisine istek gönderildi`);
      ctx.navigate('/arkadaslar?keepScroll=1');
    } catch (err) {
      errorToast(err);
      sendBtn.disabled = false;
    }
  });

  const act = (fn, msg) => async () => {
    try {
      await fn();
      if (msg) toast(msg);
      ctx.refreshCounts();
      ctx.navigate('/arkadaslar?keepScroll=1');
    } catch (err) {
      errorToast(err);
    }
  };

  const copyNo = async () => {
    try {
      await navigator.clipboard.writeText(memberNo(me.member_no));
      toast('Üye numaran kopyalandı');
    } catch {
      toast(`Üye numaran: ${memberNo(me.member_no)}`);
    }
  };

  const incoming = data.incoming.length ? h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('bell', 'pink', 'sm'), h('h2', {}, 'Arkadaşlık istekleri')), h('span', { class: 'badge danger' }, data.incoming.length)),
    data.incoming.map((r) => h('div', { class: 'person-row' },
      avatar(r.user.name, r.user.id, 'md'),
      h('div', { class: 'info' }, h('div', { class: 'name' }, r.user.name, h('span', { class: 'member-badge' }, memberNo(r.user.member_no))), h('div', { class: 'meta' }, `${timeAgo(r.created_at)} istek gönderdi`)),
      h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: act(() => api(`/friends/requests/${r.request_id}/accept`, { method: 'POST' }), `${r.user.name} ile artık arkadaşsınız 🎉`) }, icon('check'), 'Kabul et'),
      h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: act(() => api(`/friends/requests/${r.request_id}/decline`, { method: 'POST' }), 'İstek reddedildi') }, 'Reddet')))) : null;

  const feed = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('activity', 'brand', 'sm'), h('h2', {}, 'Arkadaş akışı')), h('span', { class: 'sub' }, 'Son 14 gün')),
    data.feed.length ? h('div', {}, data.feed.map((f) => h('div', { class: 'feed-item' },
      h('a', { href: `#/arkadas?id=${f.user.id}` }, avatar(f.user.name, f.user.id, 'md')),
      h('div', { class: 'body' },
        h('div', { class: 'who' }, h('a', { href: `#/arkadas?id=${f.user.id}`, style: { color: 'inherit' } }, h('b', {}, f.user.name)), ' antrenman yaptı'),
        h('div', { class: 'when' }, `${relativeDay(f.date)} · ${timeAgo(f.created_at)}`),
        h('div', { class: 'work' },
          h('b', {}, f.title),
          f.program_name && f.program_name !== f.title ? h('div', { class: 'meta' }, f.program_name) : null,
          h('div', { class: 'meta' }, f.exercise_names.slice(0, 5).join(' · ') + (f.exercise_names.length > 5 ? ` +${f.exercise_names.length - 5}` : '')),
          h('div', { class: 'stats-line' },
            f.duration_min ? h('span', {}, icon('clock'), `${f.duration_min} dk`) : null,
            h('span', {}, icon('list-checks'), `${f.set_count} set`),
            f.volume_kg ? h('span', {}, icon('dumbbell'), `${fmt0(f.volume_kg)} kg`) : null))))))
      : emptyState('activity', 'Akış boş', data.friends.length
        ? 'Arkadaşların antrenman kaydettikçe burada görünecek.'
        : 'Arkadaş ekledikçe yaptıkları antrenmanları burada göreceksin.'));

  const board = data.leaderboard.rows;
  const leaderboard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('trophy', 'amber', 'sm'), h('h2', {}, 'Bu haftanın liderleri')), h('span', { class: 'sub' }, 'Antrenman sayısı')),
    board.length > 1 || board[0]?.sessions
      ? h('div', {}, board.map((r, i) => h('div', { class: `leader-row${r.me ? ' me' : ''}` },
        h('span', { class: `rank r${i + 1}` }, i < 3 && r.sessions ? ['🥇', '🥈', '🥉'][i] : i + 1),
        avatar(r.name, r.id, ''),
        h('div', { class: 'info' }, r.me ? 'Sen' : r.name),
        h('div', { class: 'val' }, fmt0(r.sessions), h('small', {}, ' antr.')),
        h('div', { class: 'tiny muted num', style: { width: '64px', textAlign: 'right' } }, r.volume_kg ? `${fmt0(r.volume_kg)} kg` : r.minutes ? `${r.minutes} dk` : ''))))
      : emptyState('trophy', 'Henüz yarış yok', 'Arkadaş ekle ve bu hafta ilk antrenmanı sen yap!'));

  const friendsCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('users', 'blue', 'sm'), h('h2', {}, 'Arkadaşların')), h('span', { class: 'sub' }, `${data.friends.length} kişi`)),
    data.friends.length ? h('div', {}, data.friends.map((f) => {
      const p = presence(f.last_seen_at);
      return h('a', { class: 'person-row', href: `#/arkadas?id=${f.id}` },
        personAvatar(f, 'md', f.last_seen_at),
        h('div', { class: 'info' },
          h('div', { class: 'name' }, f.name, h('span', { class: 'member-badge' }, memberNo(f.member_no))),
          h('div', { class: 'meta' }, p.text)),
        h('div', { class: 'stats' },
          f.today_kcal != null ? h('div', {}, h('b', {}, fmt0(f.today_kcal)), 'kcal bugün') : null,
          f.week_workouts != null ? h('div', {}, h('b', {}, fmt0(f.week_workouts)), 'antr. hafta') : null),
        icon('chevron-right', { cls: 'muted' }));
    })) : emptyState('user-plus', 'Henüz arkadaşın yok', 'Arkadaşının üye numarasını (ör. #003) ya da e-postasını yukarıya yazarak istek gönder.'));

  /* ── tüm üyeler: + ile arkadaş ekle ── */
  const memberSearch = h('input', { type: 'search', placeholder: 'Ad ya da üye no ile ara…', 'aria-label': 'Üye ara', autocomplete: 'off' });
  const memberList = h('div', { class: 'member-list' });
  const relationBtn = (u) => {
    if (u.relation === 'me') return h('span', { class: 'badge' }, 'Sen');
    if (u.relation === 'friend') return h('a', { class: 'btn btn-icon btn-sm btn-ghost', href: `#/arkadas?id=${u.id}`, title: 'Arkadaşın', 'aria-label': `${u.name} profili` }, icon('user-check'));
    if (u.relation === 'outgoing') return h('span', { class: 'badge', title: 'Onay bekliyor' }, icon('clock'), 'İstek gitti');
    if (u.relation === 'incoming') {
      return h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: act(() => api(`/friends/requests/${u.request_id}/accept`, { method: 'POST' }), `${u.name} ile artık arkadaşsınız 🎉`) }, icon('check'), 'Kabul et');
    }
    if (data.can_add_friends === false) return null;
    return h('button', {
      class: 'btn btn-icon btn-sm btn-soft add-btn', type: 'button', title: 'Arkadaş olarak ekle', 'aria-label': `${u.name} kişisini arkadaş ekle`,
      onclick: act(() => api('/friends/requests', { method: 'POST', body: { user_id: u.id } }), `${u.name} kişisine istek gönderildi`),
    }, icon('plus'));
  };
  const drawMembers = () => {
    const q = memberSearch.value.trim().toLocaleLowerCase('tr').replace(/^#/, '');
    const list = directory.users
      .filter((u) => !q || u.name.toLocaleLowerCase('tr').includes(q) || String(u.member_no).padStart(3, '0').includes(q))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.member_no - b.member_no);
    memberList.replaceChildren(...(list.length ? list.map((u) => h('div', { class: 'person-row' },
      h('span', { class: `av-wrap${u.online ? ' online' : ''}` }, avatar(u.name, u.id, '')),
      h('div', { class: 'info' }, h('div', { class: 'name' }, u.name, h('span', { class: 'member-badge' }, memberNo(u.member_no))),
        h('div', { class: 'meta' }, u.online ? 'Çevrimiçi' : u.relation === 'friend' ? 'Arkadaşın' : '')),
      relationBtn(u))) : [h('p', { class: 'small muted', style: { padding: '8px 0' } }, 'Eşleşen üye yok.')]));
  };
  memberSearch.addEventListener('input', drawMembers);
  drawMembers();
  const membersCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' },
      h('div', { class: 'title-row' }, iconTile('users', 'violet', 'sm'), h('div', {}, h('h2', {}, 'Tüm üyeler'), h('div', { class: 'sub' }, `${directory.total} üye`))),
      h('span', { class: 'online-pill' }, h('i', {}), `${directory.online_count} çevrimiçi`)),
    h('div', { class: 'input-icon', style: { marginBottom: '6px' } }, icon('search'), memberSearch),
    memberList);

  const outgoing = data.outgoing.length ? h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Gönderdiğin istekler'), h('span', { class: 'sub' }, 'Onay bekliyor')),
    data.outgoing.map((r) => h('div', { class: 'person-row' },
      avatar(r.user.name, r.user.id, 'md'),
      h('div', { class: 'info' }, h('div', { class: 'name' }, r.user.name, h('span', { class: 'member-badge' }, memberNo(r.user.member_no))), h('div', { class: 'meta' }, timeAgo(r.created_at))),
      h('button', {
        class: 'btn btn-sm btn-ghost', type: 'button',
        onclick: async () => { if (await confirmDialog(`${r.user.name} kişisine gönderdiğin istek iptal edilsin mi?`, { okText: 'İptal et' })) act(() => api(`/friends/requests/${r.request_id}`, { method: 'DELETE' }), 'İstek iptal edildi')(); },
      }, 'İptal et')))) : null;

  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Arkadaşlar'), h('p', { class: 'muted' }, 'Arkadaşlarını ekle, antrenmanlarını gör, birlikte motive olun.')),
      h('div', { class: 'row' },
        h('span', { class: 'online-pill lg', title: 'Son 3 dakikada uygulamayı açık tutan üyeler' }, h('i', {}), `Şu an ${directory.online_count} kişi çevrimiçi`),
        h('a', { class: 'btn', href: '#/sohbet' }, icon('message-circle'), 'Sohbet'))),
    h('div', { class: 'card', style: { marginBottom: '16px' } },
      h('div', { class: 'grid grid-2', style: { alignItems: 'center' } },
        h('div', {},
          h('h2', {}, 'Arkadaş ekle'),
          h('p', { class: 'small muted', style: { margin: '4px 0 12px' } }, 'Arkadaşının üye numarasını ya da e-postasını yaz.'),
          data.can_add_friends === false
            ? h('div', { class: 'alert warn' }, h('span', { class: 'ico' }, icon('lock')), h('div', {}, 'Arkadaşlık isteği gönderme özelliğin site yöneticisi tarafından kapatıldı. Sana gelen istekleri yine kabul edebilirsin.'))
            : addForm),
        h('div', { class: 'member-card', style: { margin: 0 } },
          iconTile('badge-check', 'brand', 'lg'),
          h('div', { style: { flex: 1 } },
            h('div', { class: 'small muted' }, 'Senin üye numaran'),
            h('div', { class: 'member-big' }, memberNo(me.member_no)),
            h('div', { class: 'tiny muted' }, 'Arkadaşların seni bu numarayla ekleyebilir.')),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: copyNo }, icon('copy'), 'Kopyala')))),
    h('div', { class: 'grid grid-main' },
      h('div', { class: 'stack' }, incoming, feed),
      h('div', { class: 'stack' },
        membersCard,
        leaderboard,
        friendsCard,
        outgoing,
        h('a', { class: 'card flat row nowrap', href: '#/profil?bolum=gizlilik', style: { color: 'inherit', textDecoration: 'none' } },
          iconTile('lock', 'gray', 'sm'),
          h('div', { style: { flex: 1 } }, h('b', {}, 'Neleri paylaşıyorsun?'), h('div', { class: 'small muted' }, 'Arkadaşlarının görebileceklerini profilinden ayarla.')),
          icon('chevron-right', { cls: 'muted' })))));
}
