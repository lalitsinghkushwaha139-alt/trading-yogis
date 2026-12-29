import { ApolloClient, ApolloLink, HttpLink, InMemoryCache, from } from "@apollo/client";

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

const authLink = new ApolloLink((operation, forward) => {
  operation.setContext(({ headers = {} }) => ({
    headers: {
      ...headers,
      ...(accessToken ? { Authorization: "Bearer " + accessToken } : {})
    }
  }));
  return forward(operation);
});

const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const graphQlPath = import.meta.env.VITE_GRAPHQL_URL || "/graphql";

export const client = new ApolloClient({
  link: from([
    authLink,
    new HttpLink({
      uri: apiBase + graphQlPath,
      credentials: "include"
    })
  ]),
  cache: new InMemoryCache()
});