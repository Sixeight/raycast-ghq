import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { Action, ActionPanel, Icon, List, Toast, showToast } from "@raycast/api";
import { useEffect, useState } from "react";

import {
  createOwnerFilterData,
  createRepositoryItems,
  formatRepositoryDetailMarkdown,
  normalizeShellPath,
  parseCommandPath,
  remoteUrlToGitHubWebUrl,
} from "./repository-utils";

const execFileAsync = promisify(execFile);

async function runCommand(command, args, options = {}) {
  const { env, ...restOptions } = options;
  const { stdout } = await execFileAsync(command, args, {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 8,
    ...restOptions,
    env: {
      ...process.env,
      ...env,
    },
  });

  return stdout.trimEnd();
}

async function loadShellPath() {
  const shellPathOutput = await runCommand("/bin/zsh", ["-lc", "printf %s \"$PATH\""]);
  const shellPath = normalizeShellPath(shellPathOutput);

  if (!shellPath) {
    throw new Error("Failed to resolve PATH");
  }

  return shellPath;
}

async function resolveCommandPath(commandName) {
  const output = await runCommand("/bin/zsh", ["-lc", `command -v ${commandName}`]);
  const commandPath = parseCommandPath(output);

  if (!commandPath) {
    throw new Error(`${commandName} was not found`);
  }

  return commandPath;
}

async function loadRepositories(commandPaths) {
  const rootPath = await runCommand(commandPaths.ghq, ["root"], {
    env: { PATH: commandPaths.shellPath },
  });
  const ghqListOutput = await runCommand(commandPaths.ghq, ["list"], {
    env: { PATH: commandPaths.shellPath },
  });

  return createRepositoryItems(rootPath, ghqListOutput);
}

async function loadGitHubUrl(gitPath, repositoryPath) {
  try {
    const remoteUrl = await runCommand(gitPath, ["remote", "get-url", "origin"], { cwd: repositoryPath });
    return remoteUrlToGitHubWebUrl(remoteUrl);
  } catch {
    return null;
  }
}

async function loadRepositoryGitMetadata(gitPath, repositoryPath) {
  try {
    const [branch, statusOutput, recentCommitsOutput] = await Promise.all([
      runCommand(gitPath, ["branch", "--show-current"], { cwd: repositoryPath }),
      runCommand(gitPath, ["status", "--short"], { cwd: repositoryPath }),
      runCommand(gitPath, ["log", "-3", "--pretty=%s"], { cwd: repositoryPath }),
    ]);

    return {
      branch,
      isDirty: statusOutput.length > 0,
      recentCommits: recentCommitsOutput.split("\n").filter((line) => line.length > 0),
    };
  } catch {
    return null;
  }
}

async function ensureTmuxSession(tmuxPath, repository) {
  try {
    await runCommand(tmuxPath, ["has-session", "-t", repository.sessionName], {
      env: { PATH: repository.shellPath },
    });
  } catch {
    await runCommand(tmuxPath, ["new-session", "-d", "-s", repository.sessionName, "-c", repository.path], {
      env: { PATH: repository.shellPath },
    });
  }
}

function toErrorMessage(error) {
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return "Command execution failed";
}

export default function Command() {
  const [repositories, setRepositories] = useState([]);
  const [selectedRepositoryId, setSelectedRepositoryId] = useState(null);
  const [selectedGitHubUrl, setSelectedGitHubUrl] = useState(null);
  const [selectedRepositoryGitMetadata, setSelectedRepositoryGitMetadata] = useState(null);
  const [selectedOwner, setSelectedOwner] = useState("all");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);
  const [commandPaths, setCommandPaths] = useState(null);
  const [ownerFilterData, setOwnerFilterData] = useState({
    options: [{ title: "All Owners", value: "all" }],
    sectionsByOwner: { all: [] },
  });

  useEffect(() => {
    let didCancel = false;

    async function fetchRepositories() {
      try {
        const resolvedCommandPaths = {
          shellPath: await loadShellPath(),
          ghq: await resolveCommandPath("ghq"),
          git: await resolveCommandPath("git"),
          tmux: await resolveCommandPath("tmux"),
        };
        const items = await loadRepositories(resolvedCommandPaths);

        if (didCancel) {
          return;
        }

        setCommandPaths(resolvedCommandPaths);
        setRepositories(items);
        setOwnerFilterData(createOwnerFilterData(items));
        setSelectedRepositoryId(items[0]?.id ?? null);
      } catch (error) {
        if (didCancel) {
          return;
        }

        setErrorMessage(toErrorMessage(error));
      } finally {
        if (!didCancel) {
          setIsLoading(false);
        }
      }
    }

    fetchRepositories();

    return () => {
      didCancel = true;
    };
  }, []);

  const selectedRepository = repositories.find((repository) => repository.id === selectedRepositoryId) ?? null;
  const repositorySections = ownerFilterData.sectionsByOwner[selectedOwner] ?? ownerFilterData.sectionsByOwner.all;

  useEffect(() => {
    let didCancel = false;

    async function fetchGitHubUrl() {
      if (!selectedRepository || !commandPaths) {
        setSelectedGitHubUrl(null);
        setSelectedRepositoryGitMetadata(null);
        return;
      }

      setSelectedGitHubUrl(null);
      setSelectedRepositoryGitMetadata(null);

      const [gitHubUrl, gitMetadata] = await Promise.all([
        loadGitHubUrl(commandPaths.git, selectedRepository.path),
        loadRepositoryGitMetadata(commandPaths.git, selectedRepository.path),
      ]);

      if (didCancel) {
        return;
      }

      setSelectedGitHubUrl(gitHubUrl);
      setSelectedRepositoryGitMetadata(gitMetadata);
    }

    fetchGitHubUrl();

    return () => {
      didCancel = true;
    };
  }, [commandPaths, selectedRepository]);

  async function handleCreateTmuxSession(repository) {
    if (!commandPaths) {
      return;
    }

    try {
      await ensureTmuxSession(commandPaths.tmux, {
        ...repository,
        shellPath: commandPaths.shellPath,
      });
      await showToast({
        style: Toast.Style.Success,
        title: "Created tmux session",
        message: repository.sessionName,
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to create tmux session",
        message: toErrorMessage(error),
      });
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      onSelectionChange={setSelectedRepositoryId}
      searchBarPlaceholder="Search ghq repositories"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Owner" onChange={setSelectedOwner}>
          {ownerFilterData.options.map((option) => (
            <List.Dropdown.Item key={option.value} title={option.title} value={option.value} />
          ))}
        </List.Dropdown>
      }
    >
      {!isLoading && errorMessage ? (
        <List.EmptyView
          title="Failed to load repositories"
          description={errorMessage}
          icon={Icon.ExclamationMark}
        />
      ) : null}
      {repositorySections.map((section) => (
        <List.Section key={section.owner} title={section.owner}>
          {section.repositories.map((repository) => (
            <List.Item
              key={repository.id}
              id={repository.id}
              icon={Icon.Folder}
              title={repository.name}
              keywords={[
                repository.owner,
                repository.relativePath,
                repository.path,
                repository.sessionName,
              ]}
              detail={
                <List.Item.Detail
                  markdown={formatRepositoryDetailMarkdown(
                    repository,
                    repository.id === selectedRepositoryId ? selectedRepositoryGitMetadata : null,
                  )}
                />
              }
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Repository Path" content={repository.path} />
                  <Action
                    title="Create tmux Session"
                    icon={Icon.Terminal}
                    shortcut={{ modifiers: ["cmd"], key: "enter" }}
                    onAction={() => handleCreateTmuxSession(repository)}
                  />
                  {selectedGitHubUrl ? (
                    <Action.OpenInBrowser title="Open GitHub Repository" url={selectedGitHubUrl} />
                  ) : null}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
