module.exports = ({ user, b, sql, check, get }) => {
  const item = b.item;
  check(
    Number.isSafeInteger(item) &&
      get("operations").products.some((p) => p.id === item && !p.hidden && p.price > 0),
  );
  if (b.remove || b.post) {
    check(user, "Sign in to manage reviews.");
    if (b.remove)
      sql("delete from reviews where item=? and owner=?").run(item, user.id);
    else {
      const verified = sql(
        "select 1 from kv,json_each(kv.v,'$.lines') line where k glob 'order:*' and json_extract(kv.v,'$.owner')=? and json_extract(kv.v,'$.fulfilment')='Delivered' and json_extract(line.value,'$.id')=? limit 1",
      ).get(user.id, item);
      check(verified, "You can review this product after delivery.");
      const { author, body, stars, photos } = b.post;
      check(
        typeof author === "string" &&
          author.trim() &&
          author.length <= 48 &&
          typeof body === "string" &&
          body.trim() &&
          body.length <= 1200 &&
          Number.isInteger(stars) &&
          stars >= 1 &&
          stars <= 5,
        "Check your review.",
      );
      check(
        Array.isArray(photos) &&
          photos.length <= 3 &&
          photos.every(
            (s) =>
              typeof s === "string" &&
              s.length < 400000 &&
              /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/.test(s),
          ),
        "Please use smaller photos.",
      );
      sql(
        "insert or replace into reviews(item,owner,author,body,stars,photos,time) values(?,?,?,?,?,?,?)",
      ).run(
        item,
        user.id,
        author,
        body,
        stars,
        JSON.stringify(photos),
        Date.now(),
      );
    }
    return { ok: true };
  }
  return sql(
    "select owner=? as mine,author,body,stars,photos,time from reviews where item=? order by time desc limit 10",
  )
    .all(user?.id || 0, item)
    .map((r) => ({
      ...r,
      author: r.mine ? r.author : "Verified buyer",
      photos: JSON.parse(r.photos),
    }));
};
