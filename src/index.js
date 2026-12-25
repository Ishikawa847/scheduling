// イベント ID はこの文字だけで作る（例: SELECT lower(hex(randomblob(16)))）
const EVENT_PATH = /^\/api\/events\/([A-Za-z0-9_-]{1,64})(\/answers)?$/;

const CHOICES = ['○', '△', '×'];
const MAX_NAME_LENGTH = 30;
const MAX_ANSWERS = 50;
const MAX_BODY_LENGTH = 10_000;

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    const [, id, answers] = pathname.match(EVENT_PATH) ?? [];
    if (request.method === 'GET' && id && !answers) {
      return getEvent(env.DB, id);
    }
    if (request.method === 'POST' && id && answers) {
      return addAnswer(env.DB, id, request);
    }

    return notFound();
  },
};

async function getEvent(db, id) {
  const event = await db.prepare('SELECT title, dates FROM events WHERE id = ?').bind(id).first();
  if (!event) {
    return notFound();
  }

  const { results } = await db
    .prepare('SELECT name, choices FROM answers WHERE event_id = ? ORDER BY id')
    .bind(id)
    .all();

  return Response.json({
    title: event.title,
    dates: JSON.parse(event.dates),
    answers: results.map(({ name, choices }) => ({ name, choices: JSON.parse(choices) })),
  });
}

async function addAnswer(db, id, request) {
  const event = await db.prepare('SELECT dates FROM events WHERE id = ?').bind(id).first();
  if (!event) {
    return notFound();
  }

  const body = parseJson(await request.text());
  if (!body) {
    return error(400, '送信の内容を読み取れません。');
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  // 絵文字なども 1 文字と数える
  const nameLength = [...name].length;
  if (nameLength === 0 || nameLength > MAX_NAME_LENGTH) {
    return error(400, `名前は 1〜${MAX_NAME_LENGTH} 文字で入力してください。`);
  }

  const { choices } = body;
  const dates = JSON.parse(event.dates);
  if (
    !Array.isArray(choices) ||
    choices.length !== dates.length ||
    !choices.every((choice) => CHOICES.includes(choice))
  ) {
    return error(400, 'すべての候補日に ○ / △ / × で回答してください。');
  }

  // 同時に送られても上限を超えないように、件数の確認と追加を 1 つの SQL で行う
  const { meta } = await db
    .prepare(
      `INSERT INTO answers (event_id, name, choices)
       SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM answers WHERE event_id = ?) < ?`,
    )
    .bind(id, name, JSON.stringify(choices), id, MAX_ANSWERS)
    .run();
  if (meta.changes === 0) {
    return error(409, `回答が上限の ${MAX_ANSWERS} 件に達しているため、追加できません。`);
  }

  return Response.json({ name, choices }, { status: 201 });
}

function parseJson(text) {
  if (text.length > MAX_BODY_LENGTH) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function notFound() {
  return error(404, 'not found');
}

function error(status, message) {
  return Response.json({ error: message }, { status });
}
