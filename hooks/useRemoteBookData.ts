import { useEffect, useMemo, useState } from "react";

import type {
  PublicBookMetadata,
  PublicBookMetadataLanguage,
  PublicBookMetadataVolume,
  PublicCatalogBook,
  PublicVolumeManifest,
} from "../data/types";
import {
  buildGithubBookMetadataUrl,
  buildGithubManifestUrl,
  normalizeGithubManifest,
  normalizeGithubMetadata,
} from "../lib/github-assets";
import { useRemoteCatalog } from "./useRemoteCatalog";
import { useNetworkStatus } from "./useNetworkStatus";
import { loadJsonEntry, saveJsonEntry } from "../lib/library-data-cache";

function getMetadataCacheKey(bookId: string) {
  return `metadata:${bookId}`;
}

function getManifestCacheKey(bookId: string, languageId: string, volumeId: string) {
  return `manifest:${bookId}:${languageId}:${volumeId}`;
}

async function fetchJson<T>(url: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);

  try {
    const response = await fetch(url, {
      headers: {
        "Cache-Control": "no-cache",
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`request-failed:${response.status}`);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJsonWithGithubFallback<T>(
  primaryUrl: string,
  githubUrl: string,
  normalizeGithub: (value: T) => T,
) {
  try {
    return {
      data: await fetchJson<T>(primaryUrl),
      source: "appwrite" as const,
    };
  } catch (primaryError) {
    if (!githubUrl || githubUrl === primaryUrl) {
      throw primaryError;
    }

    return {
      data: normalizeGithub(await fetchJson<T>(githubUrl)),
      source: "github" as const,
    };
  }
}

function withCacheBust(url: string, cacheKey: string) {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}v=${encodeURIComponent(cacheKey)}`;
}

function getOrderedLanguages(languages: PublicBookMetadataLanguage[]) {
  return [...languages].sort((left, right) => {
    const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }

    return left.title.localeCompare(right.title);
  });
}

function getOrderedVolumes(volumes: PublicBookMetadataVolume[]) {
  return [...volumes].sort((left, right) => {
    const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }

    return left.title.localeCompare(right.title);
  });
}

export function useRemoteBookData(
  bookId?: string,
  languageId?: string,
  volumeId?: string,
) {
  const { catalog, error: catalogError, isLoading: isCatalogLoading, source } = useRemoteCatalog();
  const { reconnectEpoch } = useNetworkStatus();
  const [metadata, setMetadata] = useState<PublicBookMetadata | null>(null);
  const [manifest, setManifest] = useState<PublicVolumeManifest | null>(null);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [isMetadataLoading, setIsMetadataLoading] = useState(false);
  const [isManifestLoading, setIsManifestLoading] = useState(false);

  const catalogBook = useMemo<PublicCatalogBook | undefined>(() => {
    if (!catalog || !bookId) {
      return undefined;
    }

    return catalog.books.find((book) => book.id === bookId);
  }, [bookId, catalog]);

  const selectedLanguage = useMemo<PublicBookMetadataLanguage | undefined>(() => {
    if (!metadata) {
      return undefined;
    }

    const orderedLanguages = getOrderedLanguages(metadata.languages);

    return (
      orderedLanguages.find((language) => language.id === languageId) ??
      orderedLanguages.find((language) => language.id === metadata.defaultLanguageId) ??
      orderedLanguages[0]
    );
  }, [languageId, metadata]);

  const selectedVolume = useMemo<PublicBookMetadataVolume | undefined>(() => {
    if (!selectedLanguage) {
      return undefined;
    }

    const orderedVolumes = getOrderedVolumes(selectedLanguage.volumes);

    return (
      orderedVolumes.find((volume) => volume.id === volumeId) ??
      orderedVolumes.find((volume) => volume.id === selectedLanguage.defaultVolumeId) ??
      orderedVolumes[0]
    );
  }, [selectedLanguage, volumeId]);

  const remoteState = useMemo(() => {
    if (!catalogBook) {
      return "not-in-catalog" as const;
    }

    if (isMetadataLoading || isManifestLoading) {
      return "loading" as const;
    }

    if (metadataError) {
      return "metadata-error" as const;
    }

    if (!metadata) {
      return "metadata-missing" as const;
    }

    if (!selectedLanguage) {
      return "language-missing" as const;
    }

    if (!selectedVolume) {
      return "volume-missing" as const;
    }

    if (manifestError) {
      return "manifest-error" as const;
    }

    if (!manifest) {
      return "manifest-missing" as const;
    }

    return "ready" as const;
  }, [
    catalogBook,
    isManifestLoading,
    isMetadataLoading,
    manifest,
    manifestError,
    metadata,
    metadataError,
    selectedLanguage,
    selectedVolume,
  ]);

  useEffect(() => {
    let isMounted = true;

    async function loadMetadata() {
      if (!catalogBook?.metadataUrl) {
        if (isMounted) {
          setMetadata(null);
          setMetadataError(null);
          setIsMetadataLoading(false);
        }
        return;
      }

      const metadataCacheKey = getMetadataCacheKey(catalogBook.id);
      const catalogVersion = catalog?.version ?? catalog?.generatedAt ?? "metadata";

      // Serve cached metadata immediately so the screen renders without a flash.
      const cachedEntry = await loadJsonEntry<PublicBookMetadata>(metadataCacheKey);
      if (isMounted && cachedEntry) {
        setMetadata(cachedEntry.data);
        setMetadataError(null);
        setIsMetadataLoading(false);
      }

      try {
        setIsMetadataLoading(true);
        const metadataUrl = withCacheBust(catalogBook.metadataUrl, catalogVersion);
        const nextMetadataResult = await fetchJsonWithGithubFallback(
          metadataUrl,
          withCacheBust(buildGithubBookMetadataUrl(catalogBook.id), catalogVersion),
          normalizeGithubMetadata,
        );
        // Covers are public static assets. Keep them on GitHub even when the
        // catalog JSON itself was served by Appwrite, so a dead Appwrite
        // bucket cannot leave the book screen with a broken cover.
        const nextMetadata = normalizeGithubMetadata(nextMetadataResult.data);
        if (!isMounted) {
          return;
        }

        setMetadata(nextMetadata);
        setMetadataError(null);
        void saveJsonEntry(metadataCacheKey, catalogVersion, nextMetadata);
      } catch (loadError) {
        if (isMounted && !cachedEntry) {
          setMetadata(null);
          setMetadataError(loadError instanceof Error ? loadError.message : "metadata-load-failed");
        }
      } finally {
        if (isMounted) {
          setIsMetadataLoading(false);
        }
      }
    }

    void loadMetadata();

    return () => {
      isMounted = false;
    };
  }, [catalog?.generatedAt, catalog?.version, catalogBook?.metadataUrl, reconnectEpoch]);

  useEffect(() => {
    let isMounted = true;

    async function loadManifest() {
      if (!selectedVolume?.manifestUrl) {
        if (isMounted) {
          setManifest(null);
          setManifestError(null);
          setIsManifestLoading(false);
        }
        return;
      }

      const manifestCacheKey = getManifestCacheKey(
        bookId ?? "book",
        selectedLanguage?.id ?? languageId ?? "language",
        selectedVolume.id,
      );

      // Serve cached manifest immediately so the reader/detail renders without a flash.
      const cachedEntry = await loadJsonEntry<PublicVolumeManifest>(manifestCacheKey);
      if (isMounted && cachedEntry) {
        setManifest(cachedEntry.data);
        setManifestError(null);
        setIsManifestLoading(false);
      }

      try {
        setIsManifestLoading(true);
        const manifestUrl = withCacheBust(
          selectedVolume.manifestUrl,
          catalog?.version ?? catalog?.generatedAt ?? `${metadata?.id ?? bookId ?? "book"}-${metadata?.defaultLanguageId ?? "language"}`,
        );
        const nextManifestResult = await fetchJsonWithGithubFallback(
          manifestUrl,
          withCacheBust(
            buildGithubManifestUrl(
              bookId ?? selectedVolume.id,
              selectedLanguage?.id ?? languageId ?? "language",
              selectedVolume.id,
            ),
            catalog?.version ?? catalog?.generatedAt ?? "manifest",
          ),
          normalizeGithubManifest,
        );
        // Page URLs are also normalized to the GitHub asset repository. This
        // gives the reader a working image source if Appwrite fails after the
        // metadata request has already succeeded.
        const nextManifest = normalizeGithubManifest(nextManifestResult.data);
        if (!isMounted) {
          return;
        }

        setManifest(nextManifest);
        setManifestError(null);
        void saveJsonEntry(
          manifestCacheKey,
          catalog?.version ?? catalog?.generatedAt ?? "manifest",
          nextManifest,
        );
      } catch (loadError) {
        if (isMounted && !cachedEntry) {
          setManifest(null);
          setManifestError(loadError instanceof Error ? loadError.message : "manifest-load-failed");
        }
      } finally {
        if (isMounted) {
          setIsManifestLoading(false);
        }
      }
    }

    void loadManifest();

    return () => {
      isMounted = false;
    };
  }, [bookId, catalog?.generatedAt, catalog?.version, metadata?.defaultLanguageId, metadata?.id, selectedVolume?.manifestUrl, reconnectEpoch]);

  return {
    catalogBooks: catalog?.books ?? [],
    catalogBook,
    catalogError,
    isCatalogLoading,
    source,
    metadata,
    metadataError,
    isMetadataLoading,
    selectedLanguage,
    selectedVolume,
    manifest,
    manifestError,
    isManifestLoading,
    remoteState,
    hasRemoteBook: Boolean(catalogBook),
    hasRemoteMetadata: Boolean(metadata),
    hasRemoteManifest: Boolean(manifest),
  };
}
