// Every question a page may ask, by who answers it: 'reads' or 'writes'. The page's client (web/online) is made from this too. Plain data: no import.
export const SOCIAL = {
  feed: 'reads', search: 'reads', activity: 'reads', unread: 'reads', seen: 'writes', records: 'reads', recordBook: 'reads', tracks: 'reads', trackPages: 'reads', track: 'reads', renameTrack: 'writes', trackLaps: 'reads', leaderboard: 'reads', regulars: 'reads',
  lapClocks: 'reads', explore: 'reads', user: 'reads', versus: 'reads', progress: 'reads', userLaps: 'reads', userFront: 'reads', follow: 'writes', post: 'reads', telemetry: 'reads', like: 'writes', comments: 'reads', comment: 'writes', editComment: 'writes', deleteComment: 'writes',
  restoreComment: 'writes', likeComment: 'writes', mentionable: 'reads', save: 'writes', saved: 'reads', lesson: 'reads', tryCorner: 'writes', lessons: 'reads', share: 'writes', setMedia: 'writes', editPost: 'writes', weighed: 'reads', unweigh: 'writes', setVisibility: 'writes',
  exportPost: 'reads', importPost: 'writes', myLaps: 'reads', remove: 'writes', removeAll: 'writes', mute: 'writes', block: 'writes', rival: 'writes', rivals: 'reads', goals: 'reads', setGoal: 'writes', dropGoal: 'writes', learnFrom: 'reads', standing: 'reads', clubs: 'reads',
  club: 'reads', makeClub: 'writes', joinClub: 'writes', editClub: 'writes', closeClub: 'writes', challenges: 'reads', challenge: 'reads', makeChallenge: 'writes', editChallenge: 'writes', closeChallenge: 'writes', dropChallenge: 'writes', challengesOf: 'reads', hideGroup: 'writes',
  hiddenGroups: 'reads', hidden: 'reads', report: 'writes', reports: 'reads', unreport: 'writes', privacy: 'reads', setPrivacy: 'writes', me: 'reads', updateMe: 'writes', signIn: 'writes', signOut: 'writes',
} as const
/** By the file in web/src/community/api whose functions they stand for. What is not named there runs in the page, as before. */
export const COMMUNITY = {
  analyses: { analysis: 'reads', analyses: 'reads', postAnalysis: 'writes', editAnalysis: 'writes', removeAnalysis: 'writes', likeAnalysis: 'writes', answersTo: 'reads', analysisComments: 'reads', commentAnalysis: 'writes', unsayAnalysis: 'writes' },
  collections: { collections: 'reads', shelf: 'reads', collectionOf: 'reads', putCollection: 'writes', removeCollection: 'writes', collect: 'writes', orderLaps: 'writes', looked: 'writes' },
  days: { days: 'reads', day: 'reads', dayNear: 'reads', makeDay: 'writes', joinDay: 'writes', askToDay: 'writes', dayLink: 'writes', putInDay: 'writes', dayTalk: 'reads', sayInDay: 'writes', unsayInDay: 'writes' },
  duels: { duels: 'reads', duel: 'reads', askDuel: 'writes', answerDuel: 'writes', dropDuel: 'writes', grounds: 'reads', duelTalk: 'reads', sayInDuel: 'writes', unsayInDuel: 'writes' },
  messages: { threads: 'reads', thread: 'reads', messages: 'reads', startThread: 'writes', nameThread: 'writes', addToThread: 'writes', send: 'writes', reactToMessage: 'writes', readThread: 'writes', muteThread: 'writes', leaveThread: 'writes', answerRequest: 'writes', unreadThreads: 'reads', writing: 'reads', typing: 'writes' },
  beside: { beside: 'reads' },
  drivers: { myPeople: 'reads', myDrivers: 'reads', keepDriver: 'writes' },
  places: { placeReactions: 'reads', reactAt: 'writes', commentsAt: 'reads', threadAt: 'reads', gistAt: 'reads', commentAt: 'writes', reactToComment: 'writes', markAnswered: 'writes' },
  puzzle: { waiting: 'reads', puzzle: 'reads', guess: 'writes', answer: 'reads', puzzleDays: 'reads' },
  reviews: { reviews: 'reads', reviewRequest: 'reads', askReview: 'writes', closeReview: 'writes', sendReview: 'writes', changeReview: 'writes', reviewLap: 'writes', noteDone: 'writes', markHelped: 'writes', helped: 'reads' },
  stories: { stories: 'reads', rings: 'reads', row: 'reads', some: 'reads', story: 'reads', addStory: 'writes', removeStory: 'writes', seenStory: 'writes', reactToStory: 'writes', vote: 'writes', highlights: 'reads', putHighlight: 'writes', removeHighlight: 'writes' },
} as const
/** What the pages had no question for: accounts, the reader's circle, records on every device, files, staff. */
export const MORE = {
  account: { state: 'reads', sendCode: 'writes', enterCode: 'writes', passkeyOptions: 'writes', addPasskey: 'writes', passkeyChallenge: 'writes', enterPasskey: 'writes', passkeys: 'reads', removePasskey: 'writes', sessions: 'reads', lately: 'reads', endSession: 'writes', takeOut: 'reads', object: 'writes', close: 'writes', unmake: 'writes', comeBack: 'writes', lockOut: 'writes', texts: 'reads', agree: 'writes' },
  boards: { front: 'reads', pinned: 'reads', meet: 'reads', pages: 'reads', close: 'reads', top: 'reads', mine: 'reads', rivals: 'reads', names: 'reads', board: 'reads', near: 'reads', records: 'reads', tracks: 'reads', where: 'reads', art: 'reads', gaps: 'reads', versus: 'reads', found: 'reads', drivers: 'reads', people: 'reads', regulars: 'reads' },
  circle: { reader: 'reads', known: 'reads', lapsOf: 'reads', lapsAt: 'reads', outline: 'reads', badges: 'reads', telemetries: 'reads', bests: 'reads', ownBests: 'reads' },
  challenges: { page: 'reads', few: 'reads', like: 'reads', missed: 'reads' },
  clubs: { at: 'reads', page: 'reads', mine: 'reads', top: 'reads', people: 'reads', ids: 'reads', faces: 'reads', came: 'reads', days: 'reads', planDay: 'writes', notes: 'reads', pinNote: 'writes', drop: 'writes', corner: 'reads', chooseCorner: 'writes', cover: 'reads', setCover: 'writes', posts: 'reads', who: 'reads', tell: 'writes', change: 'writes', remind: 'writes', answer: 'writes', dropPost: 'writes', setQuiet: 'writes' },
  races: { of: 'reads', at: 'reads', mine: 'reads', put: 'writes', me: 'writes', hand: 'writes', drop: 'writes' },
  films: { keep: 'writes' },
  kept: { since: 'reads', put: 'writes' },
  laid: { of: 'reads', put: 'writes' },
  requests: { fresh: 'reads', looked: 'writes' },
  undo: { unsend: 'writes', resend: 'writes', removeReview: 'writes', restoreReview: 'writes' },
  notices: { about: 'reads', tell: 'writes' },
  ties: { bell: 'writes' },
  push: { key: 'reads', on: 'writes', off: 'writes', what: 'reads' },
  staff: { reports: 'reads', said: 'reads', health: 'reads', decide: 'writes', undo: 'writes', hide: 'writes', hideAt: 'writes', mean: 'writes', back: 'writes', ban: 'writes', log: 'reads', objections: 'reads', answer: 'writes' },
} as const
