import type {
  PublicBookMetadata,
  PublicCatalog,
  PublicVolumeManifest,
} from "../data/types";

const DEFAULT_OWNER = "sahilhasnain";
const DEFAULT_REPOSITORY = "islamic-library-assets";
const DEFAULT_BRANCH = "main";

function getConfig() {
  return {
    owner: DEFAULT_OWNER,
    repository: DEFAULT_REPOSITORY,
    branch: DEFAULT_BRANCH,
  };
}

function githubBaseUrl() {
  const { owner, repository, branch } = getConfig();
  return `https://cdn.jsdelivr.net/gh/${owner}/${repository}@${branch}`;
}

export function buildGithubCatalogUrl() {
  const { owner, repository, branch } = getConfig();
  return `https://raw.githubusercontent.com/${owner}/${repository}/${branch}/catalog.json`;
}

export function buildGithubBookMetadataUrl(bookId: string) {
  return `${githubBaseUrl()}/books/${encodeURIComponent(bookId)}/metadata.json`;
}

export function buildGithubManifestUrl(
  bookId: string,
  languageId: string,
  volumeId: string,
) {
  return `${githubBaseUrl()}/books/${encodeURIComponent(bookId)}/${encodeURIComponent(languageId)}/${encodeURIComponent(volumeId)}/manifest.json`;
}

export function buildGithubPageUrl(
  bookId: string,
  languageId: string,
  volumeId: string,
  fileName: string,
) {
  return `${githubBaseUrl()}/books/${encodeURIComponent(bookId)}/${encodeURIComponent(languageId)}/${encodeURIComponent(volumeId)}/${fileName}`;
}

export function buildGithubCoverUrl(bookId: string, fileName = "cover.png") {
  return `${githubBaseUrl()}/books/${encodeURIComponent(bookId)}/${fileName}`;
}

export function normalizeGithubCatalog(catalog: PublicCatalog): PublicCatalog {
  return {
    ...catalog,
    books: catalog.books.map((book) => ({
      ...book,
      coverImage: buildGithubCoverUrl(book.id),
      metadataUrl: buildGithubBookMetadataUrl(book.id),
      languages: book.languages?.map((language) => ({
        ...language,
        coverImage: language.coverImage
          ? buildGithubCoverUrl(book.id, language.coverImage.split("/").pop())
          : undefined,
      })),
    })),
  };
}

export function normalizeCatalogCovers(catalog: PublicCatalog): PublicCatalog {
  return {
    ...catalog,
    books: catalog.books.map((book) => ({
      ...book,
      coverImage: buildGithubCoverUrl(book.id),
      languages: book.languages?.map((language) => ({
        ...language,
        coverImage: language.coverImage
          ? buildGithubCoverUrl(book.id, language.coverImage.split("/").pop())
          : undefined,
      })),
    })),
  };
}

export function normalizeGithubMetadata(
  metadata: PublicBookMetadata,
): PublicBookMetadata {
  return {
    ...metadata,
    coverImage: buildGithubCoverUrl(metadata.id),
    languages: metadata.languages.map((language) => ({
      ...language,
      volumes: language.volumes.map((volume) => ({
        ...volume,
        manifestUrl: buildGithubManifestUrl(metadata.id, language.id, volume.id),
      })),
    })),
  };
}

export function normalizeGithubManifest(
  manifest: PublicVolumeManifest,
): PublicVolumeManifest {
  const baseUrl = `${githubBaseUrl()}/books/${encodeURIComponent(manifest.bookId)}/${encodeURIComponent(manifest.languageId)}/${encodeURIComponent(manifest.volumeId)}`;

  return {
    ...manifest,
    baseUrl,
    coverImage: manifest.coverImage
      ? buildGithubCoverUrl(manifest.bookId, manifest.coverImage.split("/").pop())
      : undefined,
    pages: manifest.pages?.map((page) => ({
      ...page,
      url: buildGithubPageUrl(
        manifest.bookId,
        manifest.languageId,
        manifest.volumeId,
        page.fileName,
      ),
    })),
  };
}
