export const ok = (res, data, meta) => res.json({ success: true, data, ...(meta && { meta }) });
export const created = (res, data) => res.status(201).json({ success: true, data });

/** Runs a paginated find and returns { items, meta }. */
export async function paginate(model, filter, { page, limit, sort = { createdAt: -1 }, populate, select }) {
  let q = model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit);
  if (select) q = q.select(select);
  for (const p of populate ?? []) q = q.populate(p);
  const [items, total] = await Promise.all([q.lean(), model.countDocuments(filter)]);
  return { items, meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
}

export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
