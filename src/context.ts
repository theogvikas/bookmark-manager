import { PrismaClient } from "@prisma/client";

// A single shared Prisma client for the whole app (best practice —
// creating a new one per-request would exhaust database connections).
export const prisma = new PrismaClient();

export type GraphQLContext = {
  prisma: PrismaClient;
};

export function createContext(): GraphQLContext {
  return { prisma };
}
