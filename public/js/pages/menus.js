/**
 * Menülerim: sık yenen yemekleri malzemeleri ve miktarlarıyla bir kez kaydet,
 * sonra Kalori sayfasında tek dokunuşla ekle.
 */
import { api } from '../api.js';
import {
  h, mount, MEALS, mealForNow, fmt0, fmt1, toast, errorToast, confirmDialog, loading, alertBox, icon,
} from '../ui.js';
import { createAddPanel } from '../components/add-panel.js';

export async function render(root, ctx) {
  let menus = [];
  let editor = null; // { id|null, el, destroy }

  const editorWrap = h('div');
  const listWrap = h('div', { class: 'stack' });
  const newBtn = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openEditor(null) }, icon('plus'), 'Yeni menü');

  mount(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Menülerim'),
        h('p', { class: 'muted' }, 'Sık yediğin yemekleri malzemeleri ve miktarlarıyla bir kez kaydet; Kalori sayfasında "Menülerim" sekmesinden tek dokunuşla ekle.')),
      newBtn),
    h('div', { class: 'stack' }, editorWrap, listWrap));

  async function load() {
    ({ menus } = await api('/menus'));
  }

  function closeEditor() {
    if (!editor) return;
    editor.destroy();
    editor = null;
    editorWrap.replaceChildren();
    newBtn.hidden = false;
  }

  function openEditor(menu) {
    closeEditor();
    const panel = createAddPanel(ctx, {
      mode: 'menu',
      menu,
      onMenuSaved: async () => {
        closeEditor();
        await load();
        drawList();
      },
      onCancel: closeEditor,
    });
    editor = { id: menu?.id ?? null, ...panel };
    newBtn.hidden = true;
    editorWrap.replaceChildren(h('div', { class: 'card' }, panel.el));
    setTimeout(() => editorWrap.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  }

  async function remove(menu) {
    if (!(await confirmDialog(`"${menu.name}" menüsü silinsin mi? (Günlüğe daha önce eklediklerin silinmez.)`, { okText: 'Sil', danger: true }))) return;
    try {
      await api(`/menus/${menu.id}`, { method: 'DELETE' });
      toast('Menü silindi');
      if (editor?.id === menu.id) closeEditor();
      await load();
      drawList();
    } catch (err) {
      errorToast(err);
    }
  }

  function drawList() {
    if (!menus.length) {
      listWrap.replaceChildren(h('div', { class: 'card empty' },
        h('div', { class: 'empty-ico' }, icon('bookmark')),
        h('div', { class: 'empty-title' }, 'Henüz kayıtlı menün yok'),
        h('p', { class: 'small muted', style: { margin: '6px 0 14px' } },
          'Örnek: "Yulaflı kahvaltı" → 50 gr yulaf, 200 ml süt, 1 adet muz. Bir kez kaydet, her sabah tek dokunuşla ekle.'),
        editor ? null : h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openEditor(null) }, icon('plus'), 'İlk menünü oluştur')));
      return;
    }
    const meal = mealForNow();
    const mealLabel = MEALS.find((m) => m.key === meal).label;
    listWrap.replaceChildren(...menus.map((m) => h('div', { class: 'card menu-card' },
      h('div', { class: 'card-head' },
        h('div', {},
          h('h2', {}, m.name),
          h('div', { class: 'sub' }, `${m.items.length} malzeme · 1 porsiyon = ${fmt0(m.totals.grams)} g`)),
        h('div', { class: 'menu-kcal num' }, `${fmt0(m.totals.kcal)} kcal`)),
      h('div', { class: 'macro-line' },
        h('span', {}, h('i', { class: 'dot', style: { background: 'var(--protein)' } }), `Protein ${fmt1(m.totals.protein)} g`),
        h('span', {}, h('i', { class: 'dot', style: { background: 'var(--carbs)' } }), `Karb. ${fmt1(m.totals.carbs)} g`),
        h('span', {}, h('i', { class: 'dot', style: { background: 'var(--fat)' } }), `Yağ ${fmt1(m.totals.fat)} g`)),
      h('ul', { class: 'menu-items' }, m.items.map((i) => {
        const kcal = (i.per100.kcal * i.grams) / 100;
        const amount = i.portion_label && !/^\d+([.,]\d+)? g$/.test(i.portion_label) ? `${i.portion_label} (${fmt0(i.grams)} g)` : `${fmt0(i.grams)} g`;
        return h('li', {}, h('span', { class: 'nm' }, i.name), h('span', { class: 'am muted' }, amount), h('span', { class: 'kc num' }, `${fmt0(kcal)} kcal`));
      })),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        h('a', { class: 'btn btn-primary btn-sm', href: `#/ekle?meal=${meal}&menu=${m.id}` }, `${mealLabel} bölümüne ekle`),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openEditor(m) }, 'Düzenle'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn btn-sm btn-ghost btn-danger', type: 'button', onclick: () => remove(m) }, 'Sil')))));
  }

  listWrap.replaceChildren(loading('Menüler yükleniyor…'));
  try {
    await load();
    if (ctx.params.yeni === '1' || !menus.length) openEditor(null);
    drawList();
  } catch (err) {
    listWrap.replaceChildren(alertBox('danger', null, err.message));
  }

  return () => closeEditor();
}
