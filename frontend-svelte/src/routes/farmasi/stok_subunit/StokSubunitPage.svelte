<script>
  import { onMount } from "svelte";
  import {
    Button,
    DataTable,
    DataTableSkeleton,
    Pagination,
    Select,
    SelectItem,
    Tag,
    TagSet,
    Toolbar,
    ToolbarContent,
    ToolbarSearch,
  } from "carbon-components-svelte";
  import { Renew, Settings } from "carbon-icons-svelte";

  import { pb } from "../../../pb/client.svelte";
  import EmptyState from "../../../lib/EmptyState.svelte";
  import ErrorState from "../../../lib/ErrorState.svelte";
  import PageShell from "../../../lib/PageShell.svelte";
  import { debounce, pageUpdateHandler } from "../../../lib/table";
  import { notif } from "../../../lib/notif.svelte";

  /** @type {{ id: string, subunit: string }[]} */
  let subunits = $state([]);
  let subunitId = $state("");

  /** @type {any[]} */
  let rows = $state([]);
  let loading = $state(true);
  let loadingRows = $state(false);
  let reloading = $state(false);
  let error = $state("");
  let currentPage = $state(1);
  let pageSize = $state(10);
  let totalItems = $state(0);
  let query = $state("");

  // dipakai untuk membuang respons lama saat user ganti subunit / mengetik cepat
  let loadRequestId = 0;

  const headers = [
    { key: "nama_bmhp", value: "Nama Item", width: "30%" },
    { key: "jumlah", value: "Jumlah" },
    { key: "tanggal_expired", value: "Tgl Kadaluarsa" },
    { key: "no_batch", value: "Nomor Batch" },
    { key: "labels", value: "Label" },
  ];

  /**
   * @param {string} value
   * @returns {string}
   */
  function formatDate(value) {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }

  /** Dropdown hanya berisi subunit aktif. */
  async function loadSubunits() {
    try {
      const records = await pb.collection("subunits").getFullList({
        filter: "is_active = true",
        sort: "subunit",
      });
      subunits = records.map((/** @type {any} */ r) => ({
        id: r.id,
        subunit: r.subunit,
      }));
    } catch (e) {
      notif.add({
        kind: "error",
        title: "Gagal memuat subunit",
        subtitle: /** @type {Error} */ (e).message ?? "",
        timeout: 3000,
      });
    }
  }

  /**
   * Stok subunit aktif untuk subunit terpilih. Tanpa subunit terpilih tabel
   * dikosongkan (tidak ada request).
   */
  async function loadData() {
    if (subunitId === "") {
      rows = [];
      totalItems = 0;
      error = "";
      loadingRows = false;
      return;
    }

    const requestId = ++loadRequestId;
    loadingRows = true;
    const filters = ["is_active = true", "subunit = {:subunit}"];
    /** @type {Record<string, string>} */
    const params = { subunit: subunitId };
    const q = query.trim();
    if (q !== "") {
      filters.push("item.nama_bmhp.nama_bmhp ~ {:q}");
      params.q = q;
    }

    try {
      const result = await pb.collection("stok_subunit").getList(currentPage, pageSize, {
        filter: pb.filter(filters.join(" && "), params),
        expand: "item,item.nama_bmhp,item.labels",
        sort: "created",
      });
      if (requestId !== loadRequestId) return;
      totalItems = result.totalItems;
      rows = result.items.map((/** @type {any} */ r) => {
        const item = r.expand?.["item"];
        return {
          id: r.id,
          nama_bmhp: item?.expand?.["nama_bmhp"]?.["nama_bmhp"] ?? "-",
          jumlah: r["jumlah"] ?? 0,
          tanggal_expired: formatDate(item?.["tanggal_expired"]),
          no_batch: item?.["no_batch"] || "-",
          labels: (item?.expand?.["labels"] ?? [])
            .map((/** @type {any} */ l) => l["label"])
            .join(", ") || "-",
        };
      });
      error = "";
    } catch (e) {
      if (requestId !== loadRequestId) return;
      error = /** @type {Error} */ (e).message ?? "Gagal memuat data";
    } finally {
      if (requestId === loadRequestId) loadingRows = false;
    }
  }

  async function reload() {
    reloading = true;
    await loadData();
    reloading = false;
  }

  const handlePageUpdate = pageUpdateHandler(
    () => currentPage,
    (page) => (currentPage = page),
    loadData,
  );

  /**
   * Reset ke halaman 1 lalu muat ulang. Carbon `Pagination` tidak memancarkan
   * `update` untuk perubahan `page` programatik, jadi `loadData` dipanggil
   * langsung di sini.
   */
  function reloadFromFirstPage() {
    currentPage = 1;
    loadData();
  }

  const applyQuery = debounce(reloadFromFirstPage);

  /** @param {string} value */
  function onSearch(value) {
    query = value;
    applyQuery();
  }

  /** @param {string} value */
  function onSubunitChange(value) {
    subunitId = value;
    query = "";
    reloadFromFirstPage();
  }

  onMount(() =>
    Promise.all([loadSubunits(), loadData()]).finally(() => (loading = false)),
  );
</script>

<PageShell
  title="Stok Subunit"
  subtitle="Stok aktif per subunit. Pilih subunit untuk menampilkan datanya."
>
  {#snippet actions()}
    <Button size="small" kind="tertiary" icon={Settings} href="#/subunit">
      Kelola Subunit
    </Button>
  {/snippet}
  <div class="stok-subunit__filter">
    <Select
      labelText="Subunit"
      bind:selected={subunitId}
      on:change={(/** @type {any} */ e) => onSubunitChange(e.target?.value ?? "")}
    >
      <SelectItem value="" text="Pilih subunit..." />
      {#each subunits as s (s.id)}
        <SelectItem value={s.id} text={s.subunit.toUpperCase()} />
      {/each}
    </Select>
  </div>

  {#if loading}
    <DataTableSkeleton columns={5} rows={5} {headers} />
  {:else if subunitId === ""}
    <EmptyState
      title="Pilih subunit"
      description="Pilih subunit terlebih dahulu untuk menampilkan stok subunit."
    />
  {:else if error !== ""}
    <ErrorState message="Gagal memuat stok subunit" description={error} onRetry={reload} />
  {:else if loadingRows && rows.length === 0}
    <DataTableSkeleton columns={5} rows={5} {headers} />
  {:else}
    <DataTable {headers} {rows} zebra size="short">
      <Toolbar>
        <ToolbarContent>
          <ToolbarSearch
            bind:value={query}
            placeholder="Cari nama item"
            on:input={(/** @type {any} */ e) => onSearch(e.target?.value ?? "")}
            on:clear={() => onSearch("")}
            persistent
          />
          <Button
            icon={Renew}
            iconDescription="Reload Data"
            tooltipPosition="top"
            disabled={reloading}
            on:click={reload}
          />
        </ToolbarContent>
      </Toolbar>
      <svelte:fragment slot="cell" let:cell>
        {#if cell.key === "labels" && cell.value !== "-"}
          <TagSet multiline>
            {#each cell.value.split(", ") as label}
              <Tag size="sm" type="outline">{label}</Tag>
            {/each}
          </TagSet>
        {:else if cell.key === "jumlah"}
          <div class="cell-numeric">{cell.value}</div>
        {:else}
          {cell.value}
        {/if}
      </svelte:fragment>
    </DataTable>

    {#if totalItems === 0}
      <EmptyState
        title={query.trim() !== "" ? "Tidak ada hasil" : "Stok subunit masih kosong"}
        description={query.trim() !== ""
          ? "Tidak ada item yang cocok dengan pencarian."
          : "Stok akan terisi setelah ada distribusi ke subunit ini."}
        actionLabel={query.trim() !== "" ? "Hapus pencarian" : ""}
        onAction={() => onSearch("")}
      />
    {:else}
      <Pagination
        bind:page={currentPage}
        bind:pageSize
        {totalItems}
        pageSizes={[10, 20, 50]}
        size="sm"
        on:update={handlePageUpdate}
      />
    {/if}
  {/if}
</PageShell>

<style>
  .stok-subunit__filter {
    max-width: 20rem;
    margin-bottom: 1rem;
  }

  .cell-numeric {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
