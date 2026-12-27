'use strict';

// The plan that counts now: pro only while it is paid for. A cancelled plan stays pro until the paid period ends.
function effectivePlan(user, at) {
  if (user.plan !== 'pro') return 'free';
  return !user.planUntil || user.planUntil.getTime() > at ? 'pro' : 'free';
}

// Limits of a plan, read from the config (server/limits.json), so the numbers are changed in one place.
function limitsFor(limits, plan) {
  const pro = plan === 'pro';
  return {
    projectsPerUser: pro ? limits.proProjectsPerUser : limits.projectsPerUser,
    projectsPerDay: pro ? limits.proProjectsPerDay : limits.projectsPerDay,
    storageBytesPerUser: pro ? limits.proStorageBytesPerUser : limits.storageBytesPerUser,
    membersPerProject: pro ? limits.proMembersPerProject : limits.membersPerProject,
    aiPerDay: pro ? limits.aiPerDayPro : limits.aiPerDayFree,
    aiPerMinute: pro ? limits.aiPerMinutePro : limits.aiPerMinuteFree,
  };
}

module.exports = { effectivePlan, limitsFor };
