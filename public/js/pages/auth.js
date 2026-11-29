import { api } from '../api.js';
import { h, mount, field, errorToast, toast } from '../ui.js';

export async function render(root, ctx) {
  const isRegister = ctx.path === '/kayit';
  const name = h('input', { name: 'name', autocomplete: 'name', required: true, minlength: '2', maxlength: '60', placeholder: 'Adın' });
  const email = h('input', { name: 'email', type: 'email', autocomplete: 'email', required: true, placeholder: 'ornek@mail.com' });
  const password = h('input', {
    name: 'password', type: 'password', required: true, minlength: '6',
    autocomplete: isRegister ? 'new-password' : 'current-password', placeholder: isRegister ? 'En az 6 karakter' : 'Şifren',
  });
  const submit = h('button', { class: 'btn btn-primary btn-block btn-lg', type: 'submit' }, isRegister ? 'Hesap oluştur' : 'Giriş yap');
  const showPw = h('button', {
    class: 'btn btn-sm btn-ghost pw-toggle', type: 'button', 'aria-label': 'Şifreyi göster',
    onclick: () => {
      const hidden = password.type === 'password';
      password.type = hidden ? 'text' : 'password';
      showPw.textContent = hidden ? 'Gizle' : 'Göster';
      showPw.setAttribute('aria-label', hidden ? 'Şifreyi gizle' : 'Şifreyi göster');
    },
  }, 'Göster');

  const form = h('form', { class: 'stack', novalidate: false },
    isRegister ? field('Ad', name) : null,
    field('E-posta', email),
    h('div', { class: 'pw-wrap' }, field('Şifre', password), showPw),
    submit,
    isRegister ? h('p', { class: 'tiny muted', style: { textAlign: 'center' } },
      'Kayıt olarak hesap bilgilerinin ve girdiğin kayıtların (yemek, kilo, ölçüler) bu sitede saklanacağını ve site yöneticisi tarafından görülebileceğini kabul etmiş olursun.') : null);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submit.disabled = true;
    try {
      if (isRegister) {
        const res = await api('/auth/register', { method: 'POST', body: { name: name.value, email: email.value, password: password.value } });
        if (res.claimed_local_data) toast('Hesabın oluşturuldu; daha önce girdiğin kayıtlar bu hesaba aktarıldı ✓');
        await ctx.afterAuth(res.claimed_local_data ? '/panel' : '/profil?kurulum=1');
      } else {
        await api('/auth/login', { method: 'POST', body: { email: email.value, password: password.value } });
        await ctx.afterAuth('/panel');
      }
    } catch (err) {
      errorToast(err);
      submit.disabled = false;
    }
  });

  mount(root, h('div', { class: 'auth-wrap' },
    h('div', { class: 'auth-card' },
      h('div', { class: 'auth-hero' },
        h('div', { class: 'logo-mark', 'aria-hidden': 'true' }, '🥗'),
        h('h1', {}, isRegister ? 'Aramıza katıl' : 'Tekrar hoş geldin'),
        h('p', { class: 'muted' }, 'Kalorini, makrolarını, kilonu ve yağ oranını tek yerden takip et.')),
      h('div', { class: 'card' },
        h('div', { class: 'tabs', role: 'tablist' },
          h('button', { type: 'button', class: isRegister ? '' : 'active', onclick: () => ctx.navigate('/giris') }, 'Giriş yap'),
          h('button', { type: 'button', class: isRegister ? 'active' : '', onclick: () => ctx.navigate('/kayit') }, 'Kayıt ol')),
        form),
      h('div', { class: 'auth-features' },
        h('div', {}, '📷', h('span', {}, ctx.aiEnabled
          ? 'Tabağının fotoğrafını çek, yapay zeka yemekleri ve gramajı tahmin etsin.'
          : 'Yakında: tabağının fotoğrafını çek, yemekler ve gramajlar otomatik bulunsun.')),
        h('div', {}, '✍️', h('span', {}, '"2 dilim rkmek" yazsan bile ekmek olduğunu anlar.')),
        h('div', {}, '📊', h('span', {}, 'Kilo, yağ oranı ve kalori trendlerini detaylı analizlerle izle.')),
        h('div', {}, '📱', h('span', {}, 'Telefonda ve bilgisayarda aynı e-posta ve şifreyle gir; kayıtların ikisinde de görünür.')),
        h('div', {}, '🔒', h('span', {}, 'Verilerini sadece sen görürsün.'))))));
  (isRegister ? name : email).focus();
}
