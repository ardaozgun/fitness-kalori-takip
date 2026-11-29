import { api } from '../api.js';
import {
  h, mount, icon, iconTile, bodyTabs, emptyState, segmented, field, toast, errorToast, confirmDialog, todayStr, fmtFullDate, fmt1, signed, loading,
} from '../ui.js';
import { loadImageFile, toJpeg } from '../image.js';

const POSES = [
  { value: 'front', label: 'Ön' },
  { value: 'side', label: 'Yan' },
  { value: 'back', label: 'Arka' },
  { value: 'other', label: 'Diğer' },
];
const POSE_LABEL = Object.fromEntries(POSES.map((p) => [p.value, p.label]));
const monthFmt = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86_400_000);

function modal(wide = false) {
  const dlg = h('dialog', { class: `modal${wide ? ' wide' : ''}` });
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener('cancel', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  return { dlg, close };
}

export async function render(root, ctx) {
  let photos = (await api('/progress-photos')).photos;
  let pose = '';
  const fileInput = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const listWrap = h('div');

  const reload = async () => {
    photos = (await api('/progress-photos')).photos;
    draw();
  };

  /* ── yükleme ── */
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    let loaded;
    try {
      loaded = await loadImageFile(file);
    } catch (err) {
      errorToast(err);
      return;
    }
    const image = toJpeg(loaded.img, 1280, 0.82, 1_400_000);
    const thumb = toJpeg(loaded.img, 360, 0.72, 100_000);
    URL.revokeObjectURL(loaded.url);
    let chosenPose = pose || 'front';
    const date = h('input', { type: 'date', value: todayStr(), max: todayStr() });
    const note = h('input', { maxlength: '300', placeholder: 'Not (isteğe bağlı): ör. 4. hafta, sabah aç karnına' });
    const { dlg, close } = modal();
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('save'), 'Kaydet');
    const form = h('form', { class: 'modal-body' },
      h('h2', {}, 'Form fotoğrafı ekle'),
      h('div', { class: 'photo-view' }, h('img', { src: image, alt: 'Seçilen fotoğraf' })),
      field('Poz', segmented(POSES, chosenPose, (v) => { chosenPose = v; })),
      h('div', { class: 'form-grid' }, field('Tarih', date), h('div', { class: 'wide' }, field('Not', note))),
      h('div', { class: 'private-note' }, icon('lock'), 'Bu fotoğrafı yalnızca sen görebilirsin.'),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Vazgeç'), save));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      save.disabled = true;
      try {
        await api('/progress-photos', { method: 'POST', body: { date: date.value, pose: chosenPose, note: note.value, image, thumb } });
        close();
        toast('Form fotoğrafı kaydedildi');
        await reload();
      } catch (err) {
        errorToast(err);
        save.disabled = false;
      }
    });
    dlg.append(form);
    dlg.showModal();
  });

  /* ── görüntüleme ── */
  async function view(p) {
    const { dlg, close } = modal(true);
    const body = h('div', { class: 'modal-body' }, loading());
    dlg.append(body);
    dlg.showModal();
    try {
      const { photo } = await api(`/progress-photos/${p.id}`);
      body.replaceChildren(
        h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } },
          h('div', {}, h('h2', {}, fmtFullDate(photo.date)),
            h('div', { class: 'small muted' }, [POSE_LABEL[photo.pose] || '', photo.weight_kg ? `${fmt1(photo.weight_kg)} kg` : null].filter(Boolean).join(' · '))),
          h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: close }, icon('x'))),
        h('div', { class: 'photo-view' }, h('img', { src: photo.image, alt: `${fmtFullDate(photo.date)} form fotoğrafı` })),
        photo.note ? h('p', {}, photo.note) : h('span'),
        h('div', { class: 'modal-actions' },
          h('button', {
            class: 'btn btn-danger', type: 'button',
            onclick: async () => {
              if (!(await confirmDialog('Bu fotoğraf silinsin mi?', { okText: 'Sil', danger: true }))) return;
              try {
                await api(`/progress-photos/${photo.id}`, { method: 'DELETE' });
                close();
                toast('Fotoğraf silindi');
                await reload();
              } catch (err) {
                errorToast(err);
              }
            },
          }, icon('trash'), 'Sil'),
          h('button', { class: 'btn', type: 'button', onclick: close }, 'Kapat')));
    } catch (err) {
      body.replaceChildren(h('p', {}, err.message));
    }
  }

  /* ── karşılaştırma ── */
  async function compare() {
    const pool = pose ? photos.filter((p) => p.pose === pose) : photos;
    if (pool.length < 2) return toast('Karşılaştırmak için aynı pozdan en az 2 fotoğraf gerekli.', 'error');
    const sorted = [...pool].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    const option = (p) => h('option', { value: String(p.id) }, `${fmtFullDate(p.date)} · ${POSE_LABEL[p.pose] || ''}${p.weight_kg ? ` · ${fmt1(p.weight_kg)} kg` : ''}`);
    const before = h('select', { 'aria-label': 'Önceki fotoğraf' }, sorted.map(option));
    const after = h('select', { 'aria-label': 'Sonraki fotoğraf' }, sorted.map(option));
    before.value = String(sorted[0].id);
    after.value = String(sorted[sorted.length - 1].id);
    const view2 = h('div');
    const cache = new Map();
    const full = async (id) => {
      if (!cache.has(id)) cache.set(id, api(`/progress-photos/${id}`).then((r) => r.photo));
      return cache.get(id);
    };
    const drawCompare = async () => {
      view2.replaceChildren(loading());
      const [a, b] = await Promise.all([full(Number(before.value)), full(Number(after.value))]);
      const days = daysBetween(a.date, b.date);
      const diff = a.weight_kg && b.weight_kg ? b.weight_kg - a.weight_kg : null;
      view2.replaceChildren(
        h('div', { class: 'compare' },
          h('figure', {}, h('img', { src: a.image, alt: 'Önce' }), h('figcaption', {}, h('b', {}, 'Önce'), ` · ${fmtFullDate(a.date)}`, a.weight_kg ? ` · ${fmt1(a.weight_kg)} kg` : '')),
          h('figure', {}, h('img', { src: b.image, alt: 'Sonra' }), h('figcaption', {}, h('b', {}, 'Sonra'), ` · ${fmtFullDate(b.date)}`, b.weight_kg ? ` · ${fmt1(b.weight_kg)} kg` : ''))),
        h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '12px' } },
          h('span', { class: 'badge brand' }, icon('calendar'), `${Math.abs(days)} gün`),
          diff !== null ? h('span', { class: `badge ${diff < 0 ? 'good' : diff > 0 ? 'warn' : ''}` }, icon('scale'), `${signed(diff)} kg`) : null));
    };
    before.addEventListener('change', drawCompare);
    after.addEventListener('change', drawCompare);
    const { dlg, close } = modal(true);
    dlg.append(h('div', { class: 'modal-body' },
      h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } }, h('h2', {}, 'Önce / sonra'),
        h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: close }, icon('x'))),
      h('div', { class: 'grid grid-2' }, field('Önce', before), field('Sonra', after)),
      view2));
    dlg.showModal();
    drawCompare().catch(errorToast);
  }

  function draw() {
    const shown = pose ? photos.filter((p) => p.pose === pose) : photos;
    const byDate = new Map();
    for (const p of shown) {
      if (!byDate.has(p.date)) byDate.set(p.date, []);
      byDate.get(p.date).push(p);
    }
    let lastMonth = '';
    const blocks = [];
    for (const [date, list] of byDate) {
      const m = monthFmt.format(new Date(`${date}T00:00:00Z`));
      if (m !== lastMonth) {
        blocks.push(h('div', { class: 'section-title', style: { marginTop: blocks.length ? '24px' : 0 } }, m));
        lastMonth = m;
      }
      const w = list.find((p) => p.weight_kg)?.weight_kg;
      blocks.push(h('div', { class: 'photo-day' },
        h('div', { class: 'photo-day-head' }, h('b', {}, fmtFullDate(date)), w ? h('span', { class: 'small muted' }, `${fmt1(w)} kg`) : null),
        h('div', { class: 'photo-grid' }, list.map((p) => h('button', { type: 'button', class: 'photo-tile', onclick: () => view(p), title: p.note || '' },
          h('img', { src: p.thumb, alt: `${fmtFullDate(p.date)} ${POSE_LABEL[p.pose] || ''} pozu`, loading: 'lazy' }),
          h('span', { class: 'tag' }, POSE_LABEL[p.pose] || 'Foto'))))));
    }
    const chips = h('div', { class: 'chips' }, [{ value: '', label: 'Tümü' }, ...POSES].map((p) => h('button', {
      type: 'button', class: `chip${p.value === pose ? ' active' : ''}`, onclick: () => { pose = p.value; draw(); },
    }, p.label, ` (${p.value ? photos.filter((x) => x.pose === p.value).length : photos.length})`)));
    mount(listWrap,
      photos.length ? h('div', { class: 'card' },
        h('div', { class: 'row', style: { justifyContent: 'space-between', marginBottom: '16px' } }, chips,
          h('button', { class: 'btn btn-sm', type: 'button', onclick: compare, disabled: shown.length < 2 }, icon('layers'), 'Önce / sonra')),
        blocks.length ? blocks : h('p', { class: 'muted small' }, 'Bu pozda fotoğraf yok.'))
        : h('div', { class: 'card' }, emptyState('camera', 'Henüz form fotoğrafın yok',
          'Değişimini görmek için düzenli aralıklarla (ör. 2 haftada bir) aynı ışıkta ve aynı açıdan fotoğraf çek. Ön, yan ve arka pozları ayrı ayrı kaydedebilirsin.',
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => fileInput.click() }, icon('camera'), 'İlk fotoğrafını ekle'))));
  }

  mount(root,
    bodyTabs('/form'),
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Form fotoğrafları'), h('p', { class: 'muted' }, 'Güncel formunu fotoğrafla, zamanla değişimini karşılaştır.')),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => fileInput.click() }, icon('camera'), 'Fotoğraf ekle')),
    h('div', { class: 'card flat row nowrap', style: { marginBottom: '16px' } },
      iconTile('lock', 'violet', 'sm'),
      h('div', { class: 'small' }, h('b', {}, 'Gizli: '), 'Form fotoğraflarını yalnızca sen görürsün. Arkadaşların ve site yöneticisi göremez.')),
    listWrap,
    fileInput);
  draw();
  void ctx;
}
