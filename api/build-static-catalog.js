const fs = require("node:fs/promises");
const path = require("node:path");
const ISBN_PREFIX_LENGTH = 7;

function normalizeIsbn(value) {
  return String(value ?? "").toUpperCase().replace(/[^0-9X]/g, "");
}

function isbnPrefix(value) {
  const isbn = normalizeIsbn(value);
  return isbn.length >= 10 ? isbn.slice(0, ISBN_PREFIX_LENGTH) : "";
}

async function writeStaticCatalog(catalog, outputDirectory = __dirname, source = {}) {
  const shards = new Map();
  const isbnShards = new Map();

  for (const record of catalog.records) {
    const isbns = (record.isbns || [])
      .map((item) => normalizeIsbn(typeof item === "object" ? item.valor : item))
      .filter((isbn) => isbn.length >= 10);
    const prefix = isbns.map(isbnPrefix).find(Boolean);
    if (!prefix) continue;

    if (!shards.has(prefix)) shards.set(prefix, []);
    shards.get(prefix).push(record);
    for (const isbn of isbns) {
      const indexedPrefixes = isbnShards.get(isbn) || new Set();
      indexedPrefixes.add(prefix);
      isbnShards.set(isbn, indexedPrefixes);
    }
  }

  const manifest = {
    generatedAt: catalog.loadedAt,
    fuente: {
      nombre: "Catálogo Histórico de Bibliotecas Escolares CRA",
      url: "https://bibliotecas-cra.cl/gestion/administracion-y-gestion-de-bibliotecas/catalogo-historico-cra/",
      archivo: catalog.fuente?.archivo || source.CATALOG_URL,
      ultimaCarga: catalog.loadedAt,
    },
    isbnAliases: catalog.isbnAliases || source.ISBN_ALIASES || {},
    shards: [...shards.keys()].sort(),
    isbnShards: Object.fromEntries([...isbnShards].map(([isbn, prefixes]) => [isbn, [...prefixes].sort()])),
  };

  const shardDirectory = path.join(outputDirectory, "catalogo-cra");
  await fs.mkdir(shardDirectory, { recursive: true });

  const oldManifestPath = path.join(outputDirectory, "catalogo-cra-manifest.json");
  let oldManifest;
  try {
    oldManifest = JSON.parse(await fs.readFile(oldManifestPath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  for (const prefix of oldManifest?.shards || []) {
    if (/^[0-9X]{1,13}$/.test(prefix) && !shards.has(prefix)) {
      await fs.rm(path.join(shardDirectory, `${prefix}.json`), { force: true });
    }
  }

  let totalBytes = 0;
  for (const [prefix, records] of shards) {
    const destination = path.join(shardDirectory, `${prefix}.json`);
    const content = `${JSON.stringify({ records })}\n`;
    await fs.writeFile(destination, content, "utf8");
    totalBytes += Buffer.byteLength(content);
  }

  await fs.writeFile(oldManifestPath, `${JSON.stringify(manifest)}\n`, "utf8");
  await fs.rm(path.join(outputDirectory, "catalogo-cra.json"), { force: true });
  console.log(`Índice CRA actualizado: ${catalog.records.length} registros en ${shards.size} rangos ISBN (${(totalBytes / (1024 * 1024)).toFixed(2)} MB).`);
}

async function main() {
  const { downloadCatalog, CATALOG_URL, ISBN_ALIASES } = require("./server");
  await writeStaticCatalog(await downloadCatalog(), __dirname, { CATALOG_URL, ISBN_ALIASES });
}

module.exports = { writeStaticCatalog, isbnPrefix };

if (require.main === module) {
  main().catch((error) => {
    console.error(`No se pudo generar el índice CRA: ${error.message}`);
    process.exitCode = 1;
  });
}
