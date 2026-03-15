# raycast-ghq

Raycast extension for browsing repositories managed by `ghq`.

## Features

- Search repositories by name and path
- Filter repositories by owner from the dropdown
- Copy the repository path to the clipboard
- Create a `tmux` session with `Cmd+Enter`
- Open the repository on GitHub when an `origin` remote points to GitHub
- Show branch, dirty state, and recent commits in the detail pane

## Requirements

- Raycast
- `ghq`
- `git`
- `tmux`

## Usage

1. Open `Search Repositories` from Raycast
2. Type to search repositories
3. Use the owner dropdown to narrow the list
4. Press `Enter` to copy the repository path
5. Press `Cmd+Enter` to create a `tmux` session

## Development

```bash
npm install
npm run dev
```

## Test

```bash
npm test
npx ray build -o .raycast/build
```
