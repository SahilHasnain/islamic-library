import { useEffect, useState } from "react";

import type { PublicCatalog } from "../data/types";
import {
  normalizeCatalogCovers,
  normalizeGithubCatalog,
} from "../lib/github-assets";
import { loadJsonEntry, saveJsonEntry } from "../lib/library-data-cache";
import { useNetworkStatus } from "./useNetworkStatus";

const APPWRITE_CATALOG_URL =
  "https://sgp.cloud.appwrite.io/v1/storage/buckets/public_assets/files/catalog/view?project=69a129d40030295223ed";
const GITHUB_CATALOG_URL =
  "https://raw.githubusercontent.com/sahilhasnain/islamic-library-assets/main/catalog.json";
const CATALOG_CACHE_KEY = "catalog";

function getCatalogUrls() {
  const appwriteUrl = APPWRITE_CATALOG_URL;
  const githubUrl = GITHUB_CATALOG_URL;

  return {
    appwriteUrl,
    githubUrl: githubUrl === appwriteUrl ? "" : githubUrl,
  };
}

async function fetchCatalog(url: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache",
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`catalog-request-failed:${response.status}`);
    }

    return (await response.json()) as PublicCatalog;
  } finally {
    clearTimeout(timeout);
  }
}

export function useRemoteCatalog() {
  const { appwriteUrl, githubUrl } = getCatalogUrls();
  const catalogUrl = appwriteUrl || githubUrl;
  const { reconnectEpoch } = useNetworkStatus();
  const [catalog, setCatalog] = useState<PublicCatalog | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(catalogUrl));
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<"appwrite" | "github" | "cache">("cache");

  useEffect(() => {
    let isMounted = true;

    async function loadCatalog() {
      if (!catalogUrl) {
        if (isMounted) {
          setCatalog(null);
          setIsLoading(false);
          setSource("cache");
        }
        return;
      }

      // Serve the cached catalog immediately (fast, local) so screens render
      // without waiting on the network.
      const cachedEntry = await loadJsonEntry<PublicCatalog>(CATALOG_CACHE_KEY);
      if (isMounted && cachedEntry) {
        setCatalog(normalizeCatalogCovers(cachedEntry.data));
        setSource("cache");
        setError(null);
        setIsLoading(false);
      }

      try {
        let payload: PublicCatalog;
        let nextSource: "appwrite" | "github";

        try {
          payload = await fetchCatalog(appwriteUrl);
          nextSource = "appwrite";
        } catch (appwriteError) {
          if (!githubUrl) {
            throw appwriteError;
          }

          payload = normalizeGithubCatalog(await fetchCatalog(githubUrl));
          nextSource = "github";
        }

        if (!isMounted) {
          return;
        }

        setCatalog(normalizeCatalogCovers(payload));
        setSource(nextSource);
        setError(null);
        setIsLoading(false);
        void saveJsonEntry(
          CATALOG_CACHE_KEY,
          payload.version ?? payload.generatedAt ?? "catalog",
          normalizeCatalogCovers(payload),
        );
      } catch (loadError) {
        if (!isMounted) {
          return;
        }

        if (!cachedEntry) {
          setCatalog(null);
          setError(
            loadError instanceof Error
              ? loadError.message
              : "catalog-load-failed",
          );
        }
        setIsLoading(false);
      }
    }

    void loadCatalog();

    return () => {
      isMounted = false;
    };
    // Re-run once connectivity returns so cached catalog data is refreshed.
  }, [catalogUrl, reconnectEpoch]);

  return {
    catalog,
    catalogUrl,
    error,
    hasRemoteCatalog: Boolean(catalog?.books?.length),
    isConfigured: Boolean(appwriteUrl || githubUrl),
    isLoading,
    source,
  };
}
