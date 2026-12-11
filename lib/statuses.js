// Canonical board vocabulary: the Status columns the board creates, and the
// phases a session acts on. lib/board.js and the template renderer read this;
// .github/factory/chat-session.mjs is shipped standalone to target repos so it
// keeps its own copy, guarded by a drift test (regression: F11).
export const STATUSES = ['TODO', 'Analytics', 'InProgress', 'Test', 'Review', 'Completed'];
export const PHASES = ['Analytics', 'InProgress', 'Test', 'Review'];
export const STATUS_LIST = STATUSES.join(' | ');
export const PHASE_LIST = PHASES.join(' | ');
