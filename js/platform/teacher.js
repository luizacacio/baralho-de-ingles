// Links the app to the MCP server, where Claude or ChatGPT acts as the teacher.
(() => {
  const SERVER = (self.BARALHO_SERVER || '').replace(/\/$/, '');
  let lastSent = '';
  const call = async (method, path, body, token = localStorage.teacherToken) => {
    let r;
    try {
      r = await fetch(SERVER + '/api/' + path, {
        method,
        headers: {
          ...(token ? { authorization: 'Bearer ' + token } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body && JSON.stringify(body),
      });
    } catch {
      throw { code: 'unavailable' };
    }
    if (r.status === 404 && token) throw { code: 'gone' };
    if (!r.ok) throw { code: r.status === 429 ? 'rate_limited' : 'upstream_error' };
    return r.status === 204 ? null : r.json();
  };
  self.claude.local.teacher = SERVER && {
    get on() {
      return !!localStorage.teacherToken;
    },
    get address() {
      return `${SERVER}/mcp/${localStorage.teacherToken}`;
    },
    async connect() {
      localStorage.teacherToken = (await call('POST', 'connections', null, null)).token;
      lastSent = '';
    },
    /** Erases the summary on the server, and the address stops working. */
    async disconnect() {
      await call('DELETE', 'connections').catch((e) => {
        if (e.code !== 'gone') throw e;
      });
      this.forget();
    },
    forget() {
      delete localStorage.teacherToken;
      lastSent = '';
    },
    async send(progress) {
      const s = JSON.stringify(progress);
      if (s === lastSent) return;
      await call('PUT', 'progress', progress);
      lastSent = s;
    },
    async inbox() {
      return (await call('GET', 'inbox')).items;
    },
    async received(ids) {
      await call('POST', 'inbox/ack', { ids });
    },
  };
})();
