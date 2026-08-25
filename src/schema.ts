export const typeDefs = /* GraphQL */ `
  type Folder {
    id: ID!
    name: String!
    createdAt: String!
    updatedAt: String!
    bookmarks: [Bookmark!]!
  }

  type Bookmark {
    id: ID!
    title: String!
    url: String!
    createdAt: String!
    updatedAt: String!
    folder: Folder!
  }

  """
  Cursor-based pagination wrapper (Relay-style), so clients can page
  through a folder's bookmarks without skipping/duplicating items
  even if new bookmarks are added in between page loads.
  """
  type BookmarkEdge {
    cursor: String!
    node: Bookmark!
  }

  type PageInfo {
    hasNextPage: Boolean!
    endCursor: String
  }

  type BookmarkConnection {
    edges: [BookmarkEdge!]!
    pageInfo: PageInfo!
    totalCount: Int!
  }

  type Query {
    "List all folders"
    folders: [Folder!]!

    "Get one folder with its nested bookmarks"
    folder(id: ID!): Folder

    "Search bookmarks by title (case-insensitive, partial match)"
    searchBookmarks(title: String!): [Bookmark!]!

    "Paginated bookmarks within a folder"
    bookmarksInFolder(folderId: ID!, first: Int = 10, after: String): BookmarkConnection!
  }

  type Mutation {
    createFolder(name: String!): Folder!
    renameFolder(id: ID!, name: String!): Folder!
    deleteFolder(id: ID!): Boolean!

    createBookmark(title: String!, url: String!, folderId: ID!): Bookmark!
    updateBookmark(id: ID!, title: String, url: String): Bookmark!
    moveBookmark(id: ID!, folderId: ID!): Bookmark!
    deleteBookmark(id: ID!): Boolean!
  }
`;
