import { api } from '../api.js';
import {
  h, mount, field, segmented, fmt0, fmt1, toast, errorToast, confirmDialog, parseNum, stat, alertBox, todayStr, formDialog, memberNo, formatPhone,
  icon, iconTile, avatar,
} from '../ui.js';
import { telegramCard } from '../components/telegram.js';

const MACRO_PRESETS = [
  { label: 'Dengeli', p: 30, c: 40, f: 30 },
  { label: 'Yüksek protein', p: 40, c: 30, f: 30 },
  { label: 'Düşük karbonhidrat', p: 35, c: 20, f: 45 },
  { label: 'Sporcu (karb. ağırlıklı)', p: 25, c: 55, f: 20 },
];

export async function render(root, ctx) {
  let data = await api('/profile');
  let customFoods = (await api('/foods/custom')).foods;
  let privacy = ctx.loginRequired ? await api('/privacy') : null;
  const setup = ctx.params.kurulum === '1';

  function draw() {
    const p = data.profile;
    const t = data.targets;

    const name = h('input', { value: data.user.name, minlength: '2', maxlength: '60', required: true });
    const phone = h('input', { type: 'tel', inputmode: 'tel', autocomplete: 'tel', maxlength: '20', value: formatPhone(data.user.phone), placeholder: '05xx xxx xx xx' });
    let gender = p.gender || null;
    const genderSeg = segmented([{ value: 'female', label: 'Kadın' }, { value: 'male', label: 'Erkek' }], gender, (v) => { gender = v; });
    const birth = h('input', { type: 'date', value: p.birth_date || '', max: todayStr(), min: '1900-01-01' });
    const height = h('input', { type: 'number', inputmode: 'decimal', min: '100', max: '250', step: '0.5', value: p.height_cm ?? '', placeholder: 'ör. 175' });
    const activity = h('select', {}, data.activity_levels.map((a) => h('option', { value: a.key }, `${a.label} · ×${a.factor}`)));
    activity.value = p.activity_level || 'light';
    let goal = p.goal || 'maintain';
    const rateField = h('div');
    const rate = h('select', {}, [0.25, 0.5, 0.75, 1].map((r) => h('option', { value: String(r) }, `${String(r).replace('.', ',')} kg / hafta`)));
    rate.value = String(p.weekly_rate_kg ?? 0.5);
    const showRate = () => rateField.replaceChildren(goal === 'maintain' ? h('span') : field(goal === 'lose' ? 'Haftalık kilo verme hızı' : 'Haftalık kilo alma hızı', rate,
      goal === 'lose' ? '0,5 kg/hafta çoğu kişi için sürdürülebilirdir.' : 'Yağlanmayı sınırlamak için 0,25–0,5 kg/hafta önerilir.'));
    const goalSeg = segmented([
      { value: 'lose', label: 'Kilo ver' },
      { value: 'maintain', label: 'Koru' },
      { value: 'gain', label: 'Kilo al' },
    ], goal, (v) => { goal = v; showRate(); });
    showRate();
    const target = h('input', { type: 'number', inputmode: 'decimal', min: '30', max: '300', step: '0.1', value: p.target_weight_kg ?? '', placeholder: 'ör. 70' });
    const customKcal = h('input', { type: 'number', inputmode: 'numeric', min: '800', max: '6000', step: '10', value: p.calorie_goal ?? '', placeholder: t.auto_calorie_goal ? `Otomatik: ${t.auto_calorie_goal}` : 'Otomatik' });
    const pp = h('input', { type: 'number', min: '5', max: '70', value: String(p.protein_pct ?? 30) });
    const cp = h('input', { type: 'number', min: '5', max: '80', value: String(p.carbs_pct ?? 40) });
    const fp = h('input', { type: 'number', min: '5', max: '70', value: String(p.fat_pct ?? 30) });
    const sumInfo = h('span', { class: 'small' });
    const updateSum = () => {
      const sum = (parseNum(pp.value) || 0) + (parseNum(cp.value) || 0) + (parseNum(fp.value) || 0);
      sumInfo.textContent = `Toplam: %${sum}`;
      sumInfo.style.color = sum === 100 ? 'var(--good)' : 'var(--danger)';
    };
    [pp, cp, fp].forEach((i) => i.addEventListener('input', updateSum));
    updateSum();

    const save = h('button', { class: 'btn btn-primary btn-lg', type: 'submit' }, 'Kaydet ve hedefleri hesapla');
    const form = h('form', { class: 'stack' },
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Kişisel bilgiler')),
        h('div', { class: 'form-grid' },
          field('Ad', name),
          ctx.loginRequired ? field('Telefon', phone) : null,
          field('Cinsiyet', genderSeg),
          field('Doğum tarihi', birth),
          field('Boy (cm)', height),
          h('div', { class: 'wide' }, field('Aktivite düzeyi', activity)))),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Hedef')),
        h('div', { class: 'stack' },
          goalSeg,
          h('div', { class: 'form-grid' }, field('Hedef kilo (kg)', target), rateField,
            field('Günlük kalori hedefi (isteğe bağlı)', customKcal, 'Boş bırakırsan otomatik hesaplanır.')))),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Makro dağılımı'), sumInfo),
        h('div', { class: 'chips', style: { marginBottom: '12px' } }, MACRO_PRESETS.map((m) => h('button', {
          class: 'chip', type: 'button',
          onclick: () => { pp.value = m.p; cp.value = m.c; fp.value = m.f; updateSum(); },
        }, `${m.label} (${m.p}/${m.c}/${m.f})`))),
        h('div', { class: 'form-grid' }, field('Protein %', pp), field('Karbonhidrat %', cp), field('Yağ %', fp))),
      h('div', {}, save));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      save.disabled = true;
      try {
        data = { ...data, ...(await api('/profile', {
          method: 'PUT',
          body: {
            name: name.value,
            ...(ctx.loginRequired ? { phone: phone.value } : {}),
            gender,
            birth_date: birth.value || null,
            height_cm: parseNum(height.value),
            activity_level: activity.value,
            goal,
            target_weight_kg: parseNum(target.value),
            weekly_rate_kg: parseNum(rate.value),
            calorie_goal: parseNum(customKcal.value),
            protein_pct: parseNum(pp.value),
            carbs_pct: parseNum(cp.value),
            fat_pct: parseNum(fp.value),
          },
        })) };
        ctx.setUser(data.user);
        toast('Profil kaydedildi');
        if (setup && data.targets.missing.includes('kilo')) {
          ctx.navigate('/vucut');
          return;
        }
        draw();
      } catch (err) {
        errorToast(err);
        save.disabled = false;
      }
    });

    /* ── hesaplanan hedefler ── */
    const targetsCard = h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Hesaplanan hedeflerin'), t.bmr_method ? h('span', { class: 'sub' }, `BMR: ${t.bmr_method}`) : null),
      t.missing.length ? alertBox('info', 'ℹ️', 'Otomatik hesap için eksik: ', h('b', {}, t.missing.join(', ')),
        t.missing.includes('kilo') ? h('span', {}, ' — ', h('a', { href: '#/vucut' }, 'kilonu gir'), '.') : '.') : null,
      h('div', { class: 'stat-tiles', style: { marginTop: t.missing.length ? '12px' : 0 } },
        stat('Günlük kalori hedefi', fmt0(t.calorie_goal), 'kcal', t.calorie_goal_is_custom ? 'Elle belirlendi' : t.auto_calorie_goal ? 'Otomatik' : 'Varsayılan'),
        stat('Bazal metabolizma (BMR)', fmt0(t.bmr), t.bmr ? 'kcal' : null, 'Dinlenirken harcanan'),
        stat('Günlük harcama (TDEE)', fmt0(t.tdee), t.tdee ? 'kcal' : null, `Aktivite ×${t.activity_factor}`),
        stat('Hedef farkı', t.goal_adjustment ? `${t.goal_adjustment > 0 ? '+' : ''}${fmt0(t.goal_adjustment)}` : '0', 'kcal/gün',
          t.floor_applied ? 'Güvenli alt sınır uygulandı' : null),
        stat('Protein', fmt0(t.protein_g), 'g', t.protein_per_kg ? `${fmt1(t.protein_per_kg)} g/kg` : null),
        stat('Karbonhidrat', fmt0(t.carbs_g), 'g'),
        stat('Yağ', fmt0(t.fat_g), 'g'),
        stat('Lif', fmt0(t.fiber_g), 'g'),
        stat('Su', fmt1(t.water_l), t.water_l ? 'litre' : null, 'Kilo × 33 ml'),
        stat('Yaş', fmt0(t.age), null)));

    /* ── özel besinler ── */
    const foodsCard = h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Özel besinlerim'), h('span', { class: 'sub' }, 'Sadece senin hesabında görünür')),
      customFoods.length
        ? h('div', { class: 'table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Ad'), h('th', { class: 'num' }, 'kcal/100 g'), h('th', { class: 'num' }, 'P'), h('th', { class: 'num' }, 'K'), h('th', { class: 'num' }, 'Y'), h('th', {}, 'Porsiyon'), h('th', {}, ''))),
          h('tbody', {}, customFoods.map((f) => h('tr', {},
            h('td', {}, f.name), h('td', { class: 'num' }, fmt0(f.per100.kcal)), h('td', { class: 'num' }, fmt1(f.per100.protein)),
            h('td', { class: 'num' }, fmt1(f.per100.carbs)), h('td', { class: 'num' }, fmt1(f.per100.fat)),
            h('td', {}, f.portions[0] ? `${f.portions[0].unit} = ${fmt0(f.portions[0].grams)} g` : '—'),
            h('td', {}, h('button', {
              class: 'btn btn-icon btn-ghost btn-danger', type: 'button', title: 'Sil',
              onclick: async () => {
                if (!(await confirmDialog(`"${f.name}" silinsin mi? (Günlükteki eski kayıtlar etkilenmez.)`, { okText: 'Sil', danger: true }))) return;
                try {
                  await api(`/foods/custom/${f.id}`, { method: 'DELETE' });
                  customFoods = customFoods.filter((x) => x.id !== f.id);
                  toast('Silindi');
                  draw();
                } catch (err) {
                  errorToast(err);
                }
              },
            }, icon('trash'))))))))
        : h('p', { class: 'small muted' }, 'Listede olmayan bir yiyeceği Kalori sayfasında özel besin olarak ekleyebilirsin.'));

    /* ── gizlilik: arkadaşların neleri görebilir ── */
    const toggle = (key, title, desc) => {
      const input = h('input', { type: 'checkbox', role: 'switch', 'aria-label': title });
      input.checked = Boolean(privacy?.[key]);
      input.addEventListener('change', async () => {
        try {
          privacy = await api('/privacy', { method: 'PUT', body: { [key]: input.checked } });
          toast(input.checked ? `${title}: arkadaşlarına açık` : `${title}: gizli`);
        } catch (err) {
          input.checked = !input.checked;
          errorToast(err);
        }
      });
      return h('label', { class: 'switch' }, h('div', { class: 'txt' }, h('b', {}, title), h('span', {}, desc)), input);
    };
    const privacyCard = privacy ? h('div', { class: 'card', id: 'gizlilik' },
      h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('lock', 'violet', 'sm'), h('div', {}, h('h2', {}, 'Gizlilik'), h('div', { class: 'sub' }, 'Arkadaşlarının profilinde neleri görebileceğini seç')))),
      toggle('share_meals', 'Öğünlerim', 'Bugün ne yediğin, kalorin ve son 7 gün'),
      toggle('share_workouts', 'Antrenmanlarım', 'Antrenman kayıtların, programların ve akıştaki paylaşımlar'),
      toggle('share_weight', 'Kilom', 'Güncel kilon, yağ oranın ve kilo grafiğin'),
      h('p', { class: 'tiny muted', style: { marginTop: '8px' } }, 'Arkadaş olmayan üyeler hiçbir verini göremez. Mesajların yalnızca sizin aranızdadır.')) : null;

    /* ── görünüm ── */
    const themeCard = h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('moon', 'gray', 'sm'), h('h2', {}, 'Görünüm'))),
      segmented([{ value: 'system', label: 'Sistem' }, { value: 'light', label: 'Açık' }, { value: 'dark', label: 'Koyu' }], ctx.theme(), (v) => ctx.setTheme(v)));

    /* ── hesap ── */
    const accountCard = !ctx.loginRequired ? h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Hesap')),
      h('p', { class: 'small muted' }, 'Giriş şu an kapalı (yerel mod): bu bilgisayarda tek kullanıcı olarak çalışıyorsun ve verilerin buradaki veritabanında saklanıyor.'))
      : h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Hesap'), h('span', { class: 'sub' }, data.user.email)),
      h('div', { class: 'member-card' },
        avatar(data.user.name, ctx.user.id, 'lg'),
        h('div', { style: { flex: 1 } },
          h('div', { style: { fontWeight: 700 } }, `Sitenin ${ctx.user.member_no}. üyesisin`, ctx.user.is_admin ? h('span', { class: 'badge brand', style: { marginLeft: '8px' } }, icon('shield'), 'Yönetici') : null),
          h('div', { class: 'small muted' }, 'Üye numaran kayıt sırana göre verilir ve değişmez. Arkadaşların seni bu numarayla ekleyebilir.')),
        h('div', { class: 'member-big num' }, memberNo(ctx.user.member_no))),
      ctx.user.is_admin ? h('a', { class: 'btn btn-primary', href: '#/yonetim', style: { marginBottom: '12px' } }, icon('shield'), 'Yönetim paneli: tüm üyeler') : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: changePassword }, icon('lock'), 'Şifre değiştir'),
        h('button', { class: 'btn', type: 'button', onclick: () => ctx.logout().catch(errorToast) }, icon('log-out'), 'Çıkış yap'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn btn-danger', type: 'button', onclick: resetData }, icon('rotate-ccw'), 'Verilerimi sıfırla'),
        h('button', { class: 'btn btn-danger', type: 'button', onclick: deleteAccount }, icon('trash'), 'Hesabı sil')));

    mount(root,
      h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Profil ve hedefler'),
        h('p', { class: 'muted' }, 'Bilgilerin kalori ve makro hedeflerini hesaplamak için kullanılır.'))),
      h('div', { class: 'stack' },
        setup ? alertBox('good', null, h('b', {}, 'Hoş geldin! '), 'Kişisel kalori hedefini hesaplayabilmemiz için birkaç bilgiyi doldur. Ardından ilk kilonu gireceksin.') : null,
        ctx.loginRequired && !data.user.phone ? alertBox('info', '📞', 'Profiline telefon numaranı ekle (aşağıdaki Kişisel bilgiler bölümünde).') : null,
        targetsCard,
        form,
        privacyCard,
        themeCard,
        telegramCard(),
        foodsCard,
        accountCard));
    if (ctx.params.bolum === 'gizlilik') setTimeout(() => privacyCard?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  function changePassword() {
    const current = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    const next = h('input', { type: 'password', autocomplete: 'new-password', minlength: '6', required: true });
    formDialog('Şifre değiştir', h('div', { class: 'stack' }, field('Mevcut şifre', current), field('Yeni şifre', next, 'En az 6 karakter. Diğer cihazlardaki oturumların kapanır.')), {
      async onSubmit() {
        try {
          await api('/auth/password', { method: 'POST', body: { current: current.value, next: next.value } });
          toast('Şifren değiştirildi');
          return true;
        } catch (err) {
          errorToast(err);
          return false;
        }
      },
    });
  }

  function resetData() {
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    const confirmText = h('input', { placeholder: 'SIFIRLA', autocomplete: 'off' });
    formDialog('Verilerimi sıfırla', h('div', { class: 'stack' },
      alertBox('danger', null, h('b', {}, 'Sıfırdan başla. '), 'Tüm yemek kayıtların, kilo ve ölçümlerin, antrenmanların, programların, haftalık planın, adımların, form fotoğrafların, menülerin ve dönemlerin kalıcı olarak silinir; hedeflerin varsayılana döner. Bu işlem geri alınamaz.'),
      h('p', { class: 'small muted' }, 'Hesabın, üye numaran, arkadaşların ve mesajların silinmez.'),
      field('Onay için şifren', pw),
      field('Onaylamak için SIFIRLA yaz', confirmText)), {
      okText: 'Her şeyi sil, sıfırdan başla',
      async onSubmit() {
        if (confirmText.value.trim().toLocaleUpperCase('tr') !== 'SIFIRLA') {
          toast('Onaylamak için SIFIRLA yaz.', 'error');
          return false;
        }
        try {
          await api('/auth/reset', { method: 'POST', body: { password: pw.value } });
          toast('Verilerin sıfırlandı; sıfırdan başlıyorsun 🌱');
          data = await api('/profile');
          customFoods = (await api('/foods/custom')).foods;
          if (ctx.loginRequired) privacy = await api('/privacy');
          draw();
          return true;
        } catch (err) {
          errorToast(err);
          return false;
        }
      },
    });
  }

  function deleteAccount() {
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    formDialog('Hesabı sil', h('div', { class: 'stack' },
      alertBox('danger', null, 'Tüm kayıtların, ölçümlerin, antrenmanların, arkadaşlıkların ve mesajların kalıcı olarak silinir. Bu işlem geri alınamaz.'),
      field('Onay için şifren', pw)), {
      okText: 'Hesabımı kalıcı olarak sil',
      async onSubmit() {
        try {
          await api('/auth/account', { method: 'DELETE', body: { password: pw.value } });
          toast('Hesabın silindi');
          ctx.setUser(null);
          ctx.navigate('/giris');
          return true;
        } catch (err) {
          errorToast(err);
          return false;
        }
      },
    });
  }

  draw();
}
