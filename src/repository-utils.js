export function remoteUrlToGitHubWebUrl(remoteUrl) {
  if (typeof remoteUrl !== "string" || remoteUrl.length === 0) {
    return null;
  }

  const sshMatch = remoteUrl.match(/^git@github\.com:(.+?)(?:\.git)?$/u);
  if (sshMatch) {
    return `https://github.com/${sshMatch[1]}`;
  }

  const httpsMatch = remoteUrl.match(/^https:\/\/github\.com\/(.+?)(?:\.git)?$/u);
  if (httpsMatch) {
    return `https://github.com/${httpsMatch[1]}`;
  }

  return null;
}

function sanitizeSessionPart(value) {
  return value.replaceAll(/[^A-Za-z0-9]+/gu, "-").replaceAll(/^-+|-+$/gu, "");
}

export function createTmuxSessionName(path, duplicatedNames = new Set()) {
  if (typeof path !== "string" || path.length === 0) {
    return "ghq";
  }

  const segments = path.split("/").filter((segment) => segment.length > 0);
  const repositoryName = sanitizeSessionPart(segments.at(-1) ?? "");
  const ownerName = sanitizeSessionPart(segments.at(-2) ?? "");

  const candidateName = duplicatedNames.has(repositoryName) && ownerName.length > 0 ? `${ownerName}-${repositoryName}` : repositoryName;
  const normalizedPath = candidateName.length > 0 ? candidateName : sanitizeSessionPart(path);

  if (normalizedPath.length === 0) {
    return "ghq";
  }

  return normalizedPath.slice(0, 128);
}

export function createRepositoryItems(rootPath, ghqListOutput) {
  const relativePaths = ghqListOutput
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const repositoryNames = relativePaths.map((relativePath) => {
    const segments = relativePath.split("/");
    return segments.at(-1) ?? relativePath;
  });
  const duplicatedNames = new Set(
    repositoryNames.filter((name, index) => repositoryNames.indexOf(name) !== index),
  );

  return relativePaths
    .map((relativePath) => {
      const segments = relativePath.split("/");
      const name = segments.at(-1) ?? relativePath;
      const owner = segments.at(-2) ?? "";

      return {
        id: relativePath,
        name,
        owner,
        path: `${rootPath}/${relativePath}`,
        relativePath,
        sessionName: createTmuxSessionName(relativePath, duplicatedNames),
      };
    });
}

export function parseCommandPath(commandOutput) {
  if (typeof commandOutput !== "string") {
    return null;
  }

  const [firstLine = ""] = commandOutput
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return firstLine.length > 0 ? firstLine : null;
}

export function normalizeShellPath(shellOutput) {
  if (typeof shellOutput !== "string") {
    return null;
  }

  const normalizedPath = shellOutput.trim();
  return normalizedPath.length > 0 ? normalizedPath : null;
}

export function groupRepositoriesByOwner(repositories) {
  const groupedRepositories = new Map();

  for (const repository of repositories) {
    const owner = repository.owner || "-";
    const ownerRepositories = groupedRepositories.get(owner) ?? [];
    ownerRepositories.push(repository);
    groupedRepositories.set(owner, ownerRepositories);
  }

  return [...groupedRepositories.entries()]
    .sort(([leftOwner], [rightOwner]) => leftOwner.localeCompare(rightOwner, "en", { sensitivity: "base" }))
    .map(([owner, ownerRepositories]) => ({
      owner,
      repositories: ownerRepositories,
    }));
}

export function createOwnerFilterOptions(repositories) {
  const owners = [...new Set(repositories.map((repository) => repository.owner).filter((owner) => owner && owner.length > 0))]
    .sort((leftOwner, rightOwner) => leftOwner.localeCompare(rightOwner, "en", { sensitivity: "base" }));

  return [
    { title: "All Owners", value: "all" },
    ...owners.map((owner) => ({
      title: owner,
      value: owner,
    })),
  ];
}

export function createOwnerFilterData(repositories) {
  const options = createOwnerFilterOptions(repositories);
  const sectionsByOwner = {
    all: groupRepositoriesByOwner(repositories),
  };

  for (const option of options) {
    if (option.value === "all") {
      continue;
    }

    sectionsByOwner[option.value] = groupRepositoriesByOwner(
      repositories.filter((repository) => repository.owner === option.value),
    );
  }

  return {
    options,
    sectionsByOwner,
  };
}

export function formatRepositoryDetailMarkdown(repository, gitMetadata) {
  const lines = [
    `# ${repository.name}`,
    `\`${repository.path}\``,
    "",
    `- owner: ${repository.owner || "-"}`,
    `- relative path: \`${repository.relativePath}\``,
    `- session: \`${repository.sessionName}\``,
  ];

  if (gitMetadata) {
    lines.push(`- branch: \`${gitMetadata.branch}\``);
    lines.push(`- status: ${gitMetadata.isDirty ? "dirty" : "clean"}`);
    if (gitMetadata.recentCommits.length > 0) {
      lines.push("- recent commits:");
      lines.push(...gitMetadata.recentCommits.map((commitSubject) => `  - ${commitSubject}`));
    }
  }

  return lines.join("\n");
}
