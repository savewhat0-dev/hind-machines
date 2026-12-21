module.exports = (sql) => {
  const { NOTIFY_URL: url, NOTIFY_TOKEN: token } = process.env;
  if (!token || !url?.startsWith("https://")) return () => {};
  let busy = false;
  const retryAfter = new Map();
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const row of sql(
        "select * from outbox where attempts<8 order by attempts, id limit 50",
      ).all()) {
        if (Date.now() < (retryAfter.get(row.id) || 0)) continue;
        try {
          const r = await fetch(url, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(8000),
            headers: {
              Authorization: "Bearer " + token,
              "Content-Type": "application/json",
              "Idempotency-Key": "hm-" + row.id,
            },
            body: row.payload,
          });
          if (!r.ok) throw Error();
          retryAfter.delete(row.id);
          sql("delete from outbox where id=?").run(row.id);
        } catch {
          if (row.attempts < 7) retryAfter.set(row.id, Date.now() + 30000 * 2 ** row.attempts);
          else retryAfter.delete(row.id);
          sql("update outbox set attempts=attempts+1 where id=?").run(row.id);
        }
      }
    } finally {
      busy = false;
    }
  }, 30000).unref();
  return (o, action) => {
    if (o.address?.email)
      sql("insert into outbox(payload) values(?)").run(
        JSON.stringify({
          order: o.id,
          email: o.address.email,
          action,
          amount: o.total,
          status: o.fulfilment,
          review: o.review,
          denialReason: o.denialReason,
        }),
      );
  };
};
