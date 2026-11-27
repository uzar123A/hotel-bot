const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET') {
      if (url.pathname === '/setup') {
        if (!env.BOT_TOKEN) return new Response('Set BOT_TOKEN first', { status: 500 });
        const webhook = `${url.origin}/webhook`;
        const r = await tg(env, 'setWebhook', { url: webhook });
        return json(r);
      }
      return new Response('Hotel bot is running. Open /setup once to connect Telegram.', { status: 200 });
    }
    if (request.method !== 'POST' || url.pathname !== '/webhook') return new Response('Not found', { status: 404 });
    let update;
    try { update = await request.json(); } catch { return new Response('Bad JSON', { status: 400 }); }
    try {
      if (update.message) await onMessage(update.message, env);
      if (update.callback_query) await onCallback(update.callback_query, env);
    } catch (e) {
      console.error('Update error:', e);
    }
    return new Response('OK');
  }
};

async function tg(env, method, body) {
  const r = await fetch(API(env.BOT_TOKEN, method), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  return r.json();
}
function json(x) { return new Response(JSON.stringify(x, null, 2), { headers: { 'content-type': 'application/json' } }); }

const mainText = `🏨 *ОТЕЛЬ ЗА 1 РУБЛЬ*\n\nДобро пожаловать! Выберите нужный раздел:`;
function keyboard(rows) { return { inline_keyboard: rows }; }
function btn(text, data) { return { text, callback_data: data }; }
function mainKeys(env) {
  const rows = [
    [btn('🏨 Отели', 'hotels'), btn('🔥 Акции', 'deals')],
    [btn('👤 Мой профиль', 'profile'), btn('ℹ️ Информация', 'info')],
    [btn('🆘 Поддержка', 'support')]
  ];
  if (env.WEBAPP_URL) rows.push([{ text: '🎮 Открыть игру', web_app: { url: env.WEBAPP_URL } }]);
  return keyboard(rows);
}
function backKeys() { return keyboard([[btn('⬅️ Назад', 'home'), btn('🏠 Главное меню', 'home')]]); }

async function onMessage(m, env) {
  if (!m.chat || m.chat.type !== 'private') return;
  const text = (m.text || '').trim();
  if (text.startsWith('/start')) return send(env, m.chat.id, mainText, mainKeys(env));
  if (text.startsWith('/help')) return send(env, m.chat.id, 'ℹ️ *Помощь*\n\nИспользуйте кнопки меню или команды /start, /hotels, /profile, /info, /support.', backKeys());
  if (text.startsWith('/hotels')) return send(env, m.chat.id, hotelsText(), hotelsKeys());
  if (text.startsWith('/profile')) return send(env, m.chat.id, profileText(m.from), backKeys());
  if (text.startsWith('/info')) return send(env, m.chat.id, infoText(), backKeys());
  if (text.startsWith('/support')) return send(env, m.chat.id, supportText(env), backKeys());
  return send(env, m.chat.id, 'Нажмите /start, чтобы открыть меню.', mainKeys(env));
}
function hotelsText() { return '🏨 *Каталог отелей*\n\nПока это демонстрационный каталог. Реальные отели, цены и бронирование появятся после добавления проверенных предложений.'; }
function hotelsKeys() { return keyboard([[btn('⭐ Все отели', 'all_hotels')], [btn('⬅️ Назад', 'home')]]); }
function profileText(u = {}) { return `👤 *Ваш профиль*\n\nИмя: ${esc(u.first_name || 'не указано')}\nUsername: ${u.username ? '@' + esc(u.username) : 'не указан'}\nTelegram ID: \`${u.id || 'неизвестен'}\``; }
function infoText() { return 'ℹ️ *О проекте*\n\n«ОТЕЛЬ ЗА 1 РУБЛЬ» — проект с каталогом предложений. Указанная цена в названии не означает, что реальные номера доступны за 1 рубль. Проверяйте условия каждого предложения.'; }
function supportText(env) { return `🆘 *Поддержка*\n\n${env.SUPPORT_USERNAME ? 'Напишите: ' + esc(env.SUPPORT_USERNAME) : 'Контакт поддержки пока не настроен. Владелец бота может добавить SUPPORT_USERNAME в настройках Worker.'}`; }
function esc(s) { return String(s).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
async function send(env, chat_id, text, reply_markup) {
  return tg(env, 'sendMessage', { chat_id, text, parse_mode: 'Markdown', reply_markup });
}
async function onCallback(q, env) {
  const data = q.data || '';
  await tg(env, 'answerCallbackQuery', { callback_query_id: q.id });
  let text = mainText, markup = mainKeys(env);
  if (data === 'hotels') { text = hotelsText(); markup = hotelsKeys(); }
  else if (data === 'all_hotels') { text = '⭐ *Все отели*\n\nСписок пока пуст. Владелец должен добавить реальные проверенные предложения.'; markup = backKeys(); }
  else if (data === 'deals') { text = '🔥 *Акции*\n\nПока активных акций нет. Следите за обновлениями.'; markup = backKeys(); }
  else if (data === 'profile') { text = profileText(q.from); markup = backKeys(); }
  else if (data === 'info') { text = infoText(); markup = backKeys(); }
  else if (data === 'support') { text = supportText(env); markup = backKeys(); }
  else if (data === 'home') { text = mainText; markup = mainKeys(env); }
  const msg = q.message;
  if (msg) {
    const result = await tg(env, 'editMessageText', { chat_id: msg.chat.id, message_id: msg.message_id, text, parse_mode: 'Markdown', reply_markup: markup });
    if (!result.ok && String(result.description || '').includes('message is not modified')) return;
  }
}
