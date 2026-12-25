export default {
  async fetch() {
    return Response.json({ error: 'not found' }, { status: 404 });
  },
};
