import { createYoga } from "graphql-yoga";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { typeDefs } from "./schema.ts";
import { resolvers } from "./resolvers.ts";
import { createContext } from "./context.ts";

const schema = makeExecutableSchema({ typeDefs, resolvers });

const yoga = createYoga({
  schema,
  context: createContext,
  graphqlEndpoint: "/graphql",
});

const port = Number(process.env.PORT) || 4000;

Bun.serve({
  port,
  fetch: yoga.fetch,
});

console.log(`🚀 Bookmark Manager API ready at http://localhost:${port}/graphql`);
