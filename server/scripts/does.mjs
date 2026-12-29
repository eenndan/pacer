// Each thing a person does, on a full store (scripts/many.mjs), and undone where it can be: for writes.mjs (what each costs) and most.mjs (that none comes to cost more).
/** `did(name, path, ...args)` does it and answers with what the server did. */
export async function does(me, did) {
  const run = Date.now().toString(36)
  const lap = 'many-1', track = 'many-1'
  // The invented tracks have the outline of one of the sample's: what was driven there goes round them all.
  const beside = (await me.ask('social/trackLaps', track)).items[0].id, all = await me.ask('social/tracks'), line = JSON.stringify(all.find((t) => t.id === track).outline), given = (await me.ask('social/trackLaps', all.find((t) => !t.id.startsWith('many-') && JSON.stringify(t.outline) === line).id)).items.find((x) => !x.trace.logger && !x.id.startsWith('many-'))
  await did('like a lap 9,000 liked', 'social/like', lap, true)
  await did('and take it back', 'social/like', lap, false)
  await did('save it', 'social/save', lap, true)
  await did('and take it back', 'social/save', lap, false)
  const c = await did('comment under 4,000 others', 'social/comment', lap, `Said ${run}`)
  if (c) { await did('like that comment', 'social/likeComment', c.id, true); await did('change it', 'social/editComment', c.id, `Said again ${run}`); await did('delete it', 'social/deleteComment', c.id) }
  await did('react at a place', 'community/places/reactAt', lap, 100, 'fire')
  // From the same beginning each time, and as it was at the end: in a store that is kept the second run began where the first had left it.
  const followed = (await me.ask('social/user', 'many_1')).following, within = (await me.ask('more/clubs/top', 'many-club-1')).member
  await me.ask('social/follow', 'many_1', true)
  await did('follow no more who 14,000 follow', 'social/follow', 'many_1', false)
  await did('and again', 'social/follow', 'many_1', true)
  await did('mute them', 'social/mute', 'many_1', true)
  await did('and no more', 'social/mute', 'many_1', false)
  await did('block somebody', 'social/block', 'many_9', true)
  await did('and no more', 'social/block', 'many_9', false)
  await me.ask('social/joinClub', 'many-club-1', true)
  await did('leave the largest club', 'social/joinClub', 'many-club-1', false)
  await did('and again', 'social/joinClub', 'many-club-1', true)
  if (!followed) await me.ask('social/follow', 'many_1', false)
  if (!within) await me.ask('social/joinClub', 'many-club-1', false)
  const at = Date.now(), ch = await did('make a challenge', 'social/makeChallenge', { title: `Try ${run}`, trackId: track, vehicleClass: 'Rental', startsAt: at, endsAt: at + 864e5 })
  const p = await did('share a lap at the fullest track', 'social/share', { key: `w-${run}`, track: { id: track }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: 'Rental', conditions: 'Dry', caption: '', visibility: 'public' })
  if (p) {
    await did('show it to followers alone', 'social/setVisibility', p.id, 'followers')
    await did('and to everybody', 'social/setVisibility', p.id, 'public')
    await did('change its words', 'social/editPost', p.id, { caption: 'Other words' })
    const s = await did('tell a story of it', 'community/stories/addStory', { key: `w-${run}`, attach: { kind: 'lap', postId: p.id } })
    if (s) await did('take the story away', 'community/stories/removeStory', s.id)
    await did('compare it', 'community/analyses/postAnalysis', { a: beside, b: p.id, title: 'Two laps', text: '', notes: [{ atM: 50, text: 'Here' }], visibility: 'public' })
    await did('delete the lap', 'social/remove', p.id)
  }
  if (ch) await did('delete the challenge', 'social/dropChallenge', ch.id)
  await did('look at a story', 'community/stories/seenStory', 'many-3')
  await did('write in a long conversation', 'community/messages/send', 'many-1', { text: 'Hello' })
  await did('read it', 'community/messages/readThread', 'many-1', Date.now())
  await did('Activity is read', 'social/seen', Date.now())
  await did('set a goal', 'social/setGoal', { trackId: track, vehicleClass: 'Rental', timeS: 30 })
  await did('change the name', 'social/updateMe', { name: 'Somebody Else', handle: me.handle })
}
