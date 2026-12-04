export {
  app,
  auth,
  db,
  getRequiredAuth,
  getRequiredDb,
  isFirebaseConfigured,
  useEmulators,
} from './firebase';

export {
  AppDataError,
  isAppDataError,
  toAppDataError,
  type AppDataErrorCode,
} from './errors';

export {
  assertNoUndefined,
  dateToTimestamp,
  mapInviteRedemptionDoc,
  mapProjectDoc,
  mapProjectInviteDoc,
  mapProjectMemberDoc,
  mapTaskCommentDoc,
  mapTaskDoc,
  mapUserProfileDoc,
  optionalDateToTimestamp,
  optionalTimestampToDate,
  timestampToDate,
} from './mappers';

export {
  getUserProfile,
  mapFirebaseUser,
  onAuthChange,
  reloadCurrentUser,
  sendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  upsertUserProfile,
  type AuthUserSummary,
} from './authRepo';

export {
  archiveProject,
  createProject,
  deleteProject,
  getProject,
  listUserProjects,
  restoreProject,
  subscribeProject,
  subscribeUserProjects,
  updateProject,
  updateProjectStatus,
  type CreateProjectOwnerContext,
} from './projectRepo';

export {
  getProjectMember,
  leaveProject,
  listProjectMembers,
  removeProjectMember,
  subscribeProjectMembers,
  updateMemberProfile,
  updateMemberRoleAndTitle,
  updateMemberTitle,
} from './memberRepo';

export {
  createInvite,
  generateInviteToken,
  getInvite,
  listProjectInvites,
  redeemInvite,
  revokeInvite,
  subscribeProjectInvites,
  type CreateInviteParams,
  type RedeemInviteJoinerContext,
} from './inviteRepo';

export {
  claimTask,
  createTask,
  getTask,
  listProjectTasks,
  restoreTask,
  softDeleteTask,
  subscribeProjectTasks,
  updateTask,
  type TaskQueryOptions,
} from './taskRepo';

export {
  createComment,
  deleteComment,
  listTaskComments,
  subscribeTaskComments,
  updateComment,
} from './commentRepo';
