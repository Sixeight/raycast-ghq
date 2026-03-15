import test from "node:test";
import assert from "node:assert/strict";

import {
  createOwnerFilterData,
  createRepositoryItems,
  createTmuxSessionName,
  createOwnerFilterOptions,
  formatRepositoryDetailMarkdown,
  groupRepositoriesByOwner,
  normalizeShellPath,
  parseCommandPath,
  remoteUrlToGitHubWebUrl,
} from "../src/repository-utils.js";

test("remoteUrlToGitHubWebUrl converts ssh GitHub remotes to https", () => {
  assert.equal(remoteUrlToGitHubWebUrl("git@github.com:Sixeight/raycast-ghq.git"), "https://github.com/Sixeight/raycast-ghq");
});

test("remoteUrlToGitHubWebUrl keeps https remotes and strips .git", () => {
  assert.equal(remoteUrlToGitHubWebUrl("https://github.com/Sixeight/raycast-ghq.git"), "https://github.com/Sixeight/raycast-ghq");
});

test("remoteUrlToGitHubWebUrl returns null for non GitHub remotes", () => {
  assert.equal(remoteUrlToGitHubWebUrl("git@gitlab.com:Sixeight/raycast-ghq.git"), null);
});

test("createTmuxSessionName uses the repository name when it is unique", () => {
  assert.equal(createTmuxSessionName("github.com/Sixeight/raycast-ghq"), "raycast-ghq");
});

test("createTmuxSessionName falls back to owner and repository when names collide", () => {
  assert.equal(createTmuxSessionName("github.com/Sixeight/run", new Set(["run"])), "Sixeight-run");
});

test("createTmuxSessionName trims invalid boundary characters", () => {
  assert.equal(createTmuxSessionName("/Users/tomohiro/src/_demo./"), "demo");
});

test("createRepositoryItems builds searchable metadata from ghq list output", () => {
  assert.deepEqual(
    createRepositoryItems("/Users/tomohiro/src", "github.com/Sixeight/raycast-ghq\ngithub.com/raycast/extensions\n"),
    [
      {
        id: "github.com/Sixeight/raycast-ghq",
        name: "raycast-ghq",
        owner: "Sixeight",
        path: "/Users/tomohiro/src/github.com/Sixeight/raycast-ghq",
        relativePath: "github.com/Sixeight/raycast-ghq",
        sessionName: "raycast-ghq",
      },
      {
        id: "github.com/raycast/extensions",
        name: "extensions",
        owner: "raycast",
        path: "/Users/tomohiro/src/github.com/raycast/extensions",
        relativePath: "github.com/raycast/extensions",
        sessionName: "extensions",
      },
    ],
  );
});

test("createRepositoryItems ignores empty lines", () => {
  assert.deepEqual(createRepositoryItems("/Users/tomohiro/src", "\nfoo/bar\n\n"), [
    {
      id: "foo/bar",
      name: "bar",
      owner: "foo",
      path: "/Users/tomohiro/src/foo/bar",
      relativePath: "foo/bar",
      sessionName: "bar",
    },
  ]);
});

test("createRepositoryItems uses owner fallback only for duplicated repository names", () => {
  assert.deepEqual(
    createRepositoryItems("/Users/tomohiro/src", "github.com/Sixeight/run\ngithub.com/other/run\n"),
    [
      {
        id: "github.com/Sixeight/run",
        name: "run",
        owner: "Sixeight",
        path: "/Users/tomohiro/src/github.com/Sixeight/run",
        relativePath: "github.com/Sixeight/run",
        sessionName: "Sixeight-run",
      },
      {
        id: "github.com/other/run",
        name: "run",
        owner: "other",
        path: "/Users/tomohiro/src/github.com/other/run",
        relativePath: "github.com/other/run",
        sessionName: "other-run",
      },
    ],
  );
});

test("parseCommandPath returns the first resolved binary path", () => {
  assert.equal(parseCommandPath("/opt/zerobrew/bin/ghq\n"), "/opt/zerobrew/bin/ghq");
});

test("parseCommandPath returns null for empty command output", () => {
  assert.equal(parseCommandPath("\n"), null);
});

test("normalizeShellPath trims surrounding whitespace", () => {
  assert.equal(normalizeShellPath("  /opt/zerobrew/bin:/usr/bin  \n"), "/opt/zerobrew/bin:/usr/bin");
});

test("normalizeShellPath returns null for empty output", () => {
  assert.equal(normalizeShellPath("\n"), null);
});

test("groupRepositoriesByOwner groups repositories under owner sections", () => {
  assert.deepEqual(
    groupRepositoriesByOwner([
      {
        id: "github.com/Sixeight/raycast-ghq",
        name: "raycast-ghq",
        owner: "Sixeight",
      },
      {
        id: "github.com/raycast/extensions",
        name: "extensions",
        owner: "raycast",
      },
      {
        id: "github.com/Sixeight/run",
        name: "run",
        owner: "Sixeight",
      },
    ]),
    [
      {
        owner: "raycast",
        repositories: [
          {
            id: "github.com/raycast/extensions",
            name: "extensions",
            owner: "raycast",
          },
        ],
      },
      {
        owner: "Sixeight",
        repositories: [
          {
            id: "github.com/Sixeight/raycast-ghq",
            name: "raycast-ghq",
            owner: "Sixeight",
          },
          {
            id: "github.com/Sixeight/run",
            name: "run",
            owner: "Sixeight",
          },
        ],
      },
    ],
  );
});

test("createOwnerFilterOptions prepends all owners and sorts unique owners", () => {
  assert.deepEqual(
    createOwnerFilterOptions([
      { owner: "Sixeight" },
      { owner: "raycast" },
      { owner: "Sixeight" },
    ]),
    [
      { title: "All Owners", value: "all" },
      { title: "raycast", value: "raycast" },
      { title: "Sixeight", value: "Sixeight" },
    ],
  );
});

test("createOwnerFilterData builds options and section map once", () => {
  assert.deepEqual(
    createOwnerFilterData([
      {
        id: "github.com/Sixeight/raycast-ghq",
        name: "raycast-ghq",
        owner: "Sixeight",
      },
      {
        id: "github.com/raycast/extensions",
        name: "extensions",
        owner: "raycast",
      },
    ]),
    {
      options: [
        { title: "All Owners", value: "all" },
        { title: "raycast", value: "raycast" },
        { title: "Sixeight", value: "Sixeight" },
      ],
      sectionsByOwner: {
        all: [
          {
            owner: "raycast",
            repositories: [
              {
                id: "github.com/raycast/extensions",
                name: "extensions",
                owner: "raycast",
              },
            ],
          },
          {
            owner: "Sixeight",
            repositories: [
              {
                id: "github.com/Sixeight/raycast-ghq",
                name: "raycast-ghq",
                owner: "Sixeight",
              },
            ],
          },
        ],
        raycast: [
          {
            owner: "raycast",
            repositories: [
              {
                id: "github.com/raycast/extensions",
                name: "extensions",
                owner: "raycast",
              },
            ],
          },
        ],
        Sixeight: [
          {
            owner: "Sixeight",
            repositories: [
              {
                id: "github.com/Sixeight/raycast-ghq",
                name: "raycast-ghq",
                owner: "Sixeight",
              },
            ],
          },
        ],
      },
    },
  );
});

test("formatRepositoryDetailMarkdown includes git metadata when available", () => {
  assert.equal(
    formatRepositoryDetailMarkdown(
      {
        name: "raycast-ghq",
        owner: "Sixeight",
        relativePath: "github.com/Sixeight/raycast-ghq",
        sessionName: "raycast-ghq",
        path: "/Users/tomohiro/src/github.com/Sixeight/raycast-ghq",
      },
      {
        branch: "main",
        isDirty: true,
        recentCommits: ["Add owner dropdown", "Optimize owner dropdown", "Show git metadata in detail"],
      },
    ),
    [
      "# raycast-ghq",
      "`/Users/tomohiro/src/github.com/Sixeight/raycast-ghq`",
      "",
      "- owner: Sixeight",
      "- relative path: `github.com/Sixeight/raycast-ghq`",
      "- session: `raycast-ghq`",
      "- branch: `main`",
      "- status: dirty",
      "- recent commits:",
      "  - Add owner dropdown",
      "  - Optimize owner dropdown",
      "  - Show git metadata in detail",
    ].join("\n"),
  );
});

test("formatRepositoryDetailMarkdown omits git metadata when unavailable", () => {
  assert.equal(
    formatRepositoryDetailMarkdown(
      {
        name: "raycast-ghq",
        owner: "Sixeight",
        relativePath: "github.com/Sixeight/raycast-ghq",
        sessionName: "raycast-ghq",
        path: "/Users/tomohiro/src/github.com/Sixeight/raycast-ghq",
      },
      null,
    ),
    [
      "# raycast-ghq",
      "`/Users/tomohiro/src/github.com/Sixeight/raycast-ghq`",
      "",
      "- owner: Sixeight",
      "- relative path: `github.com/Sixeight/raycast-ghq`",
      "- session: `raycast-ghq`",
    ].join("\n"),
  );
});
