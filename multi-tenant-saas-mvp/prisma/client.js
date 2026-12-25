const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

const createClient = (connectionString) =>
  new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

module.exports = { createClient };
