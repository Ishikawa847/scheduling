// イベント ID はこの文字だけで作る（例: SELECT lower(hex(randomblob(16)))）
const EVENT_PATH = /^\/api\/events\/([A-Za-z0-9_-]{1,64})$/;

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    const match = pathname.match(EVENT_PATH);
    if (request.method === 'GET' && match) {
      return getEvent(env.DB, match[1]);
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

function notFound() {
  return Response.json({ error: 'not found' }, { status: 404 });
}
