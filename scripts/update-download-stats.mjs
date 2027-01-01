const owner = "sl2365";
const token = process.env.GITHUB_TOKEN;

if (!token) {
  throw new Error("GITHUB_TOKEN is required to read release download counts.");
}

const headers = {
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${token}`,
  "X-GitHub-Api-Version": "2022-11-28"
};

async function githubJson(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`GitHub API request failed (${response.status}): ${url}`);
  }
  return response.json();
}

async function getAllReleases(repository) {
  const releases = [];
  let url = `https://api.github.com/repos/${owner}/${encodeURIComponent(repository)}/releases?per_page=100`;

  while (url) {
    const response = await fetch(url, { headers });
    if (!response.ok) {
      throw new Error(`Could not list releases for ${repository} (${response.status}).`);
    }
    releases.push(...await response.json());
    const nextLink = response.headers.get("Link")
      ?.split(",")
      .find(link => link.includes('rel="next"'));
    url = nextLink?.match(/<([^>]+)>/)?.[1] || null;
  }

  return releases;
}

const repositories = await githubJson(
  `https://api.github.com/users/${owner}/repos?type=owner&per_page=100`
);
const plugins = repositories
  .filter(repository => !repository.private && repository.topics?.includes("plugin"))
  .sort((a, b) => a.name.localeCompare(b.name));

const stats = {};

for (const repository of plugins) {
  const [latestRelease, releases] = await Promise.all([
    githubJson(`https://api.github.com/repos/${owner}/${encodeURIComponent(repository.name)}/releases/latest`)
      .catch(error => {
        if (error.message.includes("(404)")) return null;
        throw error;
      }),
    getAllReleases(repository.name)
  ]);

  const assetName = `${repository.name}.rar`;
  const latestAsset = latestRelease?.assets?.find(asset => asset.name === assetName);
  const totalDownloads = releases.reduce(
    (total, release) => total + release.assets.reduce(
      (releaseTotal, asset) => releaseTotal + asset.download_count,
      0
    ),
    0
  );

  stats[repository.name] = {
    latest: latestAsset?.download_count ?? 0,
    total: totalDownloads
  };
}

const output = {
  updated_at: new Date().toISOString(),
  plugins: stats
};

process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
