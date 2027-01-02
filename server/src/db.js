'use strict';
const { Sequelize, DataTypes } = require('sequelize');
const { normalize } = require('./search');

function defineModels(sequelize) {
  const User = sequelize.define(
    'User',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
      passwordHash: { type: DataTypes.STRING(100), allowNull: false },
      displayName: { type: DataTypes.STRING(40), allowNull: false },
      role: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'user' },
      failedAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      lockedUntil: { type: DataTypes.DATE, allowNull: true },
      passwordChangedAt: { type: DataTypes.DATE, allowNull: true },
      // Empty until the link from the letter is used: such an account cannot sign in.
      emailVerifiedAt: { type: DataTypes.DATE, allowNull: true },
      // New diagrams of the current UTC day: a counter, so deleting a diagram does not give the quota back.
      createdDay: { type: DataTypes.STRING(10), allowNull: true },
      createdCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      plan: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'free' },
      planStatus: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'none' },
      planUntil: { type: DataTypes.DATE, allowNull: true },
      billingCustomerId: { type: DataTypes.STRING(64), allowNull: true },
      billingSubscriptionId: { type: DataTypes.STRING(64), allowNull: true },
      searchText: { type: DataTypes.STRING(300), allowNull: false, defaultValue: '' },
    },
    {
      tableName: 'users',
      hooks: {
        beforeSave: (u) => {
          u.searchText = normalize(`${u.displayName} ${u.email}`);
        },
      },
    },
  );

  const Project = sequelize.define(
    'Project',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      title: { type: DataTypes.STRING(80), allowNull: false },
      description: { type: DataTypes.STRING(500), allowNull: false, defaultValue: '' },
      notation: { type: DataTypes.STRING(40), allowNull: false },
      mode: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'strict' },
      textStyle: { type: DataTypes.STRING(90), allowNull: false, defaultValue: '' },
      kind: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'diagram' },
      source: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
      visibility: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'private' },
      searchText: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: '' },
      rev: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
      deletedAt: { type: DataTypes.DATE, allowNull: true },
      clientId: { type: DataTypes.STRING(64), allowNull: true },
    },
    {
      tableName: 'projects',
      indexes: [
        { unique: true, fields: ['ownerId', 'clientId'], name: 'projects_owner_client' },
        { fields: ['ownerId', 'createdAt'], name: 'projects_owner_created' },
      ],
      hooks: {
        beforeSave: (p) => {
          p.searchText = normalize(`${p.title} ${p.description}`);
        },
      },
    },
  );

  const ProjectVersion = sequelize.define(
    'ProjectVersion',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      projectId: { type: DataTypes.UUID, allowNull: false },
      rev: { type: DataTypes.INTEGER, allowNull: false },
      title: { type: DataTypes.STRING(80), allowNull: false },
      notation: { type: DataTypes.STRING(40), allowNull: false },
      source: { type: DataTypes.TEXT, allowNull: false },
    },
    {
      tableName: 'project_versions',
      updatedAt: false,
      indexes: [{ unique: true, fields: ['projectId', 'rev'], name: 'project_versions_project_rev' }],
    },
  );

  const ProjectMember = sequelize.define(
    'ProjectMember',
    {
      projectId: { type: DataTypes.UUID, primaryKey: true },
      userId: { type: DataTypes.UUID, primaryKey: true },
      // `access` is the older read/write form, kept in step with the role (editor = write, the others = read).
      access: { type: DataTypes.STRING(5), allowNull: false },
      role: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'viewer' },
    },
    { tableName: 'project_members' },
  );

  const ProjectInvitation = sequelize.define(
    'ProjectInvitation',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      projectId: { type: DataTypes.UUID, allowNull: false },
      invitedById: { type: DataTypes.UUID, allowNull: false },
      email: { type: DataTypes.STRING(254), allowNull: false },
      role: { type: DataTypes.STRING(10), allowNull: false },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
    },
    {
      tableName: 'project_invitations',
      indexes: [
        { unique: true, fields: ['projectId', 'email'], name: 'project_invitations_project_email' },
        { fields: ['email'], name: 'project_invitations_email' },
      ],
    },
  );

  const ProjectComment = sequelize.define(
    'ProjectComment',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      projectId: { type: DataTypes.UUID, allowNull: false },
      authorId: { type: DataTypes.UUID, allowNull: false },
      parentId: { type: DataTypes.UUID, allowNull: true },
      elementId: { type: DataTypes.STRING(120), allowNull: true },
      body: { type: DataTypes.STRING(2000), allowNull: false },
      resolvedAt: { type: DataTypes.DATE, allowNull: true },
      resolvedById: { type: DataTypes.UUID, allowNull: true },
    },
    {
      tableName: 'project_comments',
      indexes: [
        { fields: ['projectId', 'createdAt'], name: 'project_comments_project_created' },
        { fields: ['parentId'], name: 'project_comments_parent' },
      ],
    },
  );

  // Only a hash of the refresh token is stored, so a database leak does not leak sessions.
  const RefreshToken = sequelize.define(
    'RefreshToken',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      revokedAt: { type: DataTypes.DATE, allowNull: true },
      rotatedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'refresh_tokens', timestamps: false },
  );

  const PasswordReset = sequelize.define(
    'PasswordReset',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'password_resets', updatedAt: false },
  );

  const EmailConfirmation = sequelize.define(
    'EmailConfirmation',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'email_confirmations', updatedAt: false },
  );

  const AiUsage = sequelize.define(
    'AiUsage',
    {
      userId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      day: { type: DataTypes.STRING(10), allowNull: false, primaryKey: true },
      count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { tableName: 'ai_usage', timestamps: false },
  );

  const AiSpend = sequelize.define(
    'AiSpend',
    {
      month: { type: DataTypes.STRING(7), allowNull: false, primaryKey: true },
      micro: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { tableName: 'ai_spend', timestamps: false },
  );

  const RequestLog = sequelize.define(
    'RequestLog',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      method: { type: DataTypes.STRING(10), allowNull: false },
      path: { type: DataTypes.STRING(200), allowNull: false },
      status: { type: DataTypes.INTEGER, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: true },
      ip: { type: DataTypes.STRING(64), allowNull: true },
      durationMs: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'request_logs', updatedAt: false },
  );

  const RateLimit = sequelize.define(
    'RateLimit',
    {
      key: { type: DataTypes.STRING(200), primaryKey: true, allowNull: false },
      count: { type: DataTypes.INTEGER, allowNull: false },
      resetAt: { type: DataTypes.DATE, allowNull: false },
    },
    { tableName: 'rate_limits', timestamps: false, indexes: [{ name: 'rate_limits_reset_at', fields: ['resetAt'] }] },
  );

  User.hasMany(Project, { foreignKey: { name: 'ownerId', allowNull: false }, onDelete: 'CASCADE' });
  Project.belongsTo(User, { as: 'owner', foreignKey: { name: 'ownerId', allowNull: false } });
  Project.hasMany(ProjectVersion, { foreignKey: 'projectId', onDelete: 'CASCADE' });
  Project.hasMany(ProjectMember, { foreignKey: 'projectId', onDelete: 'CASCADE' });
  ProjectMember.belongsTo(Project, { foreignKey: 'projectId' });
  Project.hasMany(ProjectInvitation, { foreignKey: 'projectId', onDelete: 'CASCADE' });
  ProjectInvitation.belongsTo(Project, { as: 'project', foreignKey: 'projectId' });
  User.hasMany(ProjectInvitation, { foreignKey: 'invitedById', onDelete: 'CASCADE' });
  ProjectInvitation.belongsTo(User, { as: 'invitedBy', foreignKey: 'invitedById' });
  Project.hasMany(ProjectComment, { foreignKey: 'projectId', onDelete: 'CASCADE' });
  ProjectComment.belongsTo(User, { as: 'author', foreignKey: 'authorId' });
  User.hasMany(ProjectComment, { foreignKey: 'authorId', onDelete: 'CASCADE' });
  ProjectComment.hasMany(ProjectComment, { as: 'replies', foreignKey: 'parentId', onDelete: 'CASCADE' });
  User.hasMany(ProjectMember, { foreignKey: 'userId', onDelete: 'CASCADE' });
  ProjectMember.belongsTo(User, { as: 'user', foreignKey: 'userId' });
  User.hasMany(RefreshToken, { foreignKey: 'userId', onDelete: 'CASCADE' });
  const BillingEvent = sequelize.define(
    'BillingEvent',
    {
      id: { type: DataTypes.STRING(64), primaryKey: true },
      type: { type: DataTypes.STRING(40), allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: true },
    },
    { tableName: 'billing_events', updatedAt: false },
  );

  User.hasMany(AiUsage, { foreignKey: 'userId', onDelete: 'CASCADE' });
  User.hasMany(PasswordReset, { foreignKey: 'userId', onDelete: 'CASCADE' });
  User.hasMany(EmailConfirmation, { foreignKey: 'userId', onDelete: 'CASCADE' });

  const WaitlistRequest = sequelize.define('WaitlistRequest', require('./waitlist-model').columns, { tableName: 'waitlist_requests', timestamps: false });
  const FeedbackReport = sequelize.define('FeedbackReport', require('./feedback-model').columns, { tableName: 'feedback_reports', timestamps: false });
  const LessonProgress = sequelize.define(
    'LessonProgress',
    {
      userId: { type: DataTypes.UUID, primaryKey: true },
      lessonId: { type: DataTypes.STRING(40), primaryKey: true },
      stepId: { type: DataTypes.STRING(40), primaryKey: true },
      doneAt: { type: DataTypes.DATE, allowNull: false },
    },
    { tableName: 'lesson_progress', timestamps: false },
  );
  User.hasMany(LessonProgress, { foreignKey: 'userId', onDelete: 'CASCADE' });

  const Job = sequelize.define(
    'Job',
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      userId: { type: DataTypes.UUID, allowNull: false },
      kind: { type: DataTypes.STRING(40), allowNull: false },
      payload: { type: DataTypes.JSONB, allowNull: false },
      idempotencyKey: { type: DataTypes.STRING(100), allowNull: true },
      status: { type: DataTypes.STRING(10), allowNull: false },
      attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      maxAttempts: { type: DataTypes.INTEGER, allowNull: false },
      runAfter: { type: DataTypes.DATE, allowNull: false },
      lockedUntil: { type: DataTypes.DATE, allowNull: true },
      result: { type: DataTypes.JSONB, allowNull: true },
      error: { type: DataTypes.STRING(40), allowNull: true },
      finishedAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      tableName: 'jobs',
      indexes: [
        { name: 'jobs_status_run_after', fields: ['status', 'runAfter'] },
        { name: 'jobs_user_idempotency', fields: ['userId', 'idempotencyKey'], unique: true },
      ],
    },
  );
  User.hasMany(Job, { foreignKey: 'userId', onDelete: 'CASCADE' });

  return {
    User,
    Project,
    ProjectVersion,
    ProjectMember,
    ProjectInvitation,
    ProjectComment,
    RefreshToken,
    PasswordReset,
    EmailConfirmation,
    AiUsage,
    AiSpend,
    BillingEvent,
    RequestLog,
    RateLimit,
    WaitlistRequest,
    FeedbackReport,
    LessonProgress,
    Job,
  };
}

async function createDatabase(config) {
  const sequelize = new Sequelize(config.databaseUrl, { dialect: 'postgres', logging: false });
  const models = defineModels(sequelize);
  await sequelize.authenticate();
  if (config.dbSync) await sequelize.sync();
  return { sequelize, transaction: (work) => sequelize.transaction(work), ...models };
}

module.exports = { createDatabase };
