function regionIndex(data) {
  const shapes = [];
  for (const [name, polys] of data)
    for (const rings of polys) {
      let west = 180,
        east = -180,
        south = 90,
        north = -90;
      const points = [];
      for (const ring of rings) {
        const line = [];
        for (let i = 0; i < ring.length; i += 2) {
          const x = ring[i] / 1000,
            y = ring[i + 1] / 1000;
          west = Math.min(west, x);
          east = Math.max(east, x);
          south = Math.min(south, y);
          north = Math.max(north, y);
          if (
            !line.length ||
            Math.abs(x - line.at(-1)[0]) + Math.abs(y - line.at(-1)[1]) >
              (name.endsWith(", India") ? 0.08 : 0.38) ||
            i === ring.length - 2
          ) {
            const a = (x * Math.PI) / 180,
              b = (y * Math.PI) / 180;
            line.push([
              x,
              y,
              Math.sin(a) * Math.cos(b),
              Math.cos(a) * Math.cos(b),
              Math.sin(b),
            ]);
          }
        }
        points.push(line);
      }
      shapes.push({ name, rings, points, west, east, south, north });
    }
  function inside(r, x, y) {
    let hit = false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if (
        r[i + 1] > y !== r[j + 1] > y &&
        x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]
      )
        hit = !hit;
    }
    return hit;
  }
  function at(x, y) {
    for (const s of shapes)
      if (
        x >= s.west &&
        x <= s.east &&
        y >= s.south &&
        y <= s.north &&
        inside(s.rings[0], x * 1000, y * 1000) &&
        !s.rings.slice(1).some((r) => inside(r, x * 1000, y * 1000))
      )
        return s.name;
    return "";
  }
  function draw(ctx, R, cx, cy, lng, lat, map, selected) {
    const rad = Math.PI / 180,
      L = lng * rad,
      B = lat * rad,
      cl = Math.cos(L),
      sl = Math.sin(L),
      cb = Math.cos(B),
      sb = Math.sin(B);
    ctx.save();
    ctx.lineWidth = 0.65;
    for (const s of shapes) {
      const on = selected === s.name;
      if (!on && Math.max(s.east - s.west, s.north - s.south) * rad * R < 2)
        continue;
      ctx.beginPath();
      let visible = false,
        complete = true;
      for (const line of s.points) {
        let pen = false,
          prev = 0;
        for (const [lon, phi, a, b, c] of line) {
          const v = b * cl + a * sl;
          if (!map && v * cb + c * sb < 0) {
            pen = false;
            complete = false;
            continue;
          }
          const x =
              cx +
              R *
                (map
                  ? (((lon - lng + 540) % 360) - 180) * rad
                  : a * cl - b * sl),
            y = cy - R * (map ? (phi - lat) * rad : c * cb - v * sb);
          if (map && pen && Math.abs(x - prev) > R * 3) {
            pen = false;
            complete = false;
          }
          if (pen) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          visible = pen = true;
          prev = x;
        }
      }
      if (visible) {
        ctx.strokeStyle = on ? "#a10923" : "#37678199";
        if (on && complete) {
          ctx.fillStyle = "#cf0a294d";
          ctx.fill("evenodd");
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  return { at, draw };
}
if (typeof module !== "undefined") module.exports = regionIndex;
