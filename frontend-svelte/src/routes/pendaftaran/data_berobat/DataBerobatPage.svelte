<script>
  import { onMount } from "svelte";
  import {
    Button,
    DataTable,
    DataTableSkeleton,
    DatePicker,
    DatePickerInput,
    Modal,
    MultiSelect,
    Pagination,
    Select,
    SelectItem,
    Tag,
    Text,
    Toolbar,
    ToolbarContent,
    ToolbarSearch,
  } from "carbon-components-svelte";
  import { Indonesian } from "flatpickr/dist/l10n/id";
  import { Add, Edit, Renew, TrashCan } from "carbon-icons-svelte";

  import { pb } from "../../../pb/client.svelte";
  import EmptyState from "../../../lib/EmptyState.svelte";
  import ErrorState from "../../../lib/ErrorState.svelte";
  import PageShell from "../../../lib/PageShell.svelte";
  import { debounce, pageUpdateHandler, sortParam } from "../../../lib/table";
  import { notif } from "../../../lib/notif.svelte";
  import { DataBerobatUpdateSchema } from "../../../validation-schema";

  /** @typedef {{ id: string, text: string }} Pilihan */

  /** @type {any[]} */
  let rows = $state([]);
  let loading = $state(true);
  let error = $state("");
  let searchTerm = $state("");
  let startDate = $state("");
  let endDate = $state("");
  let dateRangeError = $state("");
  let reloading = $state(false);
  let currentPage = $state(1);
  let pageSize = $state(10);
  let totalItems = $state(0);
  /** @type {string | undefined} */
  let sortKey = $state("tanggal_berobat");
  /** @type {"ascending" | "descending" | "none"} */
  let sortDirection = $state("descending");

  // opsi dropdown untuk modal edit
  /** @type {Pilihan[]} */
  let pasienOptions = $state([]);
  /** @type {Pilihan[]} */
  let peresepOptions = $state([]);
  /** @type {Pilihan[]} */
  let diagnosaOptions = $state([]);

  let openEditModal = $state(false);
  let editTargetId = $state("");
  let editTanggal = $state("");
  let editPasienId = $state("");
  let editPeresepId = $state("");
  /** @type {string[]} */
  let editDiagnosaIds = $state([]);
  let editSubunit = $state("");
  /** @type {{ nama: string, batch: string, jumlah: number, signa: string }[]} */
  let editResep = $state([]);
  let loadingEdit = $state(false);
  let savingEdit = $state(false);

  let openDeleteModal = $state(false);
  let deleteTargetId = $state("");
  let deleteTargetName = $state("");
  let deleting = $state(false);

  /** @type {{ key: string, value: string, width?: string, sort?: false }[]} */
  const headers = [
    { key: "tanggal_berobat", value: "Tanggal Berobat", width: "12rem" },
    { key: "pasien", value: "Pasien", width: "20%" },
    { key: "peresep", value: "Peresep" },
    { key: "subunit", value: "Subunit" },
    { key: "diagnosa", value: "Diagnosa" },
    { key: "resep", value: "Resep" },
    { key: "actions", value: "Actions", sort: false },
  ];

  /**
   * @param {string} value
   * @returns {string}
   */
  function formatDate(value) {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
    return date.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }

  /**
   * Diagnosa disimpan apa adanya (sesuai input); tabel menampilkannya Title Case.
   *
   * @param {string} value
   * @returns {string}
   */
  function titleCase(value) {
    return value.replace(/\S+/g, (word) => word.charAt(0).toUpperCase() + word.slice(1));
  }

  /** @param {any} record */
  function toRow(record) {
    const diagnosa = (record.expand?.diagnosa ?? [])
      .map((/** @type {any} */ d) => d["nama_diagnosa"])
      .filter(Boolean)
      .map(titleCase)
      .join(", ");
    const resep = Array.isArray(record["data_resep"]) ? record["data_resep"].length : 0;
    return {
      id: record.id,
      tanggal_berobat: formatDate(record["tanggal_berobat"]),
      // Nama pasien/peresep disimpan lowercase; tabel menampilkannya uppercase.
      pasien: (record.expand?.nama_pasien?.["nama_pasien"] ?? "-").toUpperCase(),
      peresep: (record.expand?.nama_peresep?.["nama_peresep"] ?? "-").toUpperCase(),
      subunit: record.expand?.subunit?.["subunit"] ?? "-",
      diagnosa: diagnosa || "-",
      resep,
    };
  }

  async function loadData() {
    const filters = [];
    /** @type {Record<string, string>} */
    const params = {};
    const q = searchTerm.trim();
    if (q !== "") {
      filters.push("nama_pasien.nama_pasien ~ {:q}");
      params.q = q;
    }
    // Kolom date disimpan sebagai datetime UTC; batas awal/akhir hari dipakai
    // supaya kunjungan pada tanggal akhir ikut tersaring.
    if (startDate !== "") {
      filters.push("tanggal_berobat >= {:startDate}");
      params.startDate = `${startDate} 00:00:00.000Z`;
    }
    if (endDate !== "") {
      filters.push("tanggal_berobat <= {:endDate}");
      params.endDate = `${endDate} 23:59:59.999Z`;
    }
    try {
      const result = await pb.collection("data_berobat").getList(currentPage, pageSize, {
        filter: filters.length > 0 ? pb.filter(filters.join(" && "), params) : "",
        expand: "nama_pasien,nama_peresep,subunit,diagnosa",
        sort: sortParam(sortKey, sortDirection, "-tanggal_berobat"),
      });
      totalItems = result.totalItems;
      rows = result.items.map(toRow);
      error = "";
    } catch (e) {
      error = /** @type {Error} */ (e).message ?? "Gagal memuat data";
    }
  }

  async function loadOptions() {
    try {
      const [pasien, peresep, diagnosa] = await Promise.all([
        pb.collection("data_pasien").getFullList({ sort: "nama_pasien" }),
        pb.collection("data_peresep").getFullList({ sort: "nama_peresep" }),
        pb.collection("data_diagnosa").getFullList({ sort: "nama_diagnosa" }),
      ]);
      pasienOptions = pasien.map((/** @type {any} */ r) => ({
        id: r.id,
        text: `${r["nama_pasien"].toUpperCase()} · ${r["nomor_kartu"]}`,
      }));
      peresepOptions = peresep.map((/** @type {any} */ r) => ({
        id: r.id,
        text: r["nama_peresep"].toUpperCase(),
      }));
      diagnosaOptions = diagnosa.map((/** @type {any} */ r) => ({
        id: r.id,
        text: titleCase(r["nama_diagnosa"]),
      }));
    } catch (e) {
      notif.add({
        kind: "error",
        title: "Gagal memuat pilihan pasien/peresep/diagnosa",
        subtitle: /** @type {Error} */ (e).message ?? "",
        timeout: 3000,
      });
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

  const applySearch = debounce(reloadFromFirstPage);

  /** @param {string} value */
  function onSearch(value) {
    searchTerm = value;
    applySearch();
  }

  /** @returns {boolean} `true` bila filter tanggal valid dan boleh dimuat */
  function validateDateRange() {
    if (startDate !== "" && endDate !== "" && startDate > endDate) {
      dateRangeError = "Tanggal awal tidak boleh melebihi tanggal akhir.";
      return false;
    }
    dateRangeError = "";
    return true;
  }

  /**
   * Carbon memancarkan `change` sebelum `bind:value` terbarui, jadi nilai baru
   * dibaca dari `event.detail.dateStr` agar filter langsung memakai tanggal
   * yang dipilih.
   *
   * @param {"start" | "end"} kind
   * @param {CustomEvent<string | { selectedDates: Date[], dateStr: string }>} event
   */
  function onDateChange(kind, event) {
    const detail = event.detail;
    const raw = typeof detail === "string" ? detail : (detail?.dateStr ?? "");
    const value = typeof raw === "string" ? raw.trim() : "";
    if (kind === "start") startDate = value;
    else endDate = value;
    if (!validateDateRange()) return;
    reloadFromFirstPage();
  }

  function resetFilters() {
    searchTerm = "";
    startDate = "";
    endDate = "";
    dateRangeError = "";
    reloadFromFirstPage();
  }

  /**
   * Sorting dikerjakan server-side; `preventDefault` mencegah DataTable
   * mengurutkan hanya halaman aktif.
   *
   * @param {CustomEvent<{ key: string | null, direction: "ascending" | "descending" | "none" }>} event
   */
  function onSort(event) {
    event.preventDefault();
    sortKey = event.detail.key ?? "tanggal_berobat";
    sortDirection = event.detail.direction;
    reloadFromFirstPage();
  }

  /**
   * @param {"success" | "error"} kind
   * @param {string} title
   * @param {string} [subtitle]
   */
  function notify(kind, title, subtitle = "") {
    notif.add({ kind, title, subtitle, timeout: 3000 });
  }

  /**
   * Baris stok yang dirujuk data_resep di-expand agar nama item dan batch
   * tampil di modal edit.
   * @param {any[]} dataResep
   */
  async function loadResepDetail(dataResep) {
    const hasil = [];
    for (const entry of dataResep) {
      const stokId = Object.keys(entry ?? {})[0];
      const value = entry?.[stokId];
      if (!stokId || !Array.isArray(value)) continue;
      let nama = stokId;
      let batch = "-";
      try {
        const stok = await pb.collection("stok_subunit").getOne(stokId, {
          expand: "item,item.nama_bmhp",
        });
        const item = stok["expand"]?.["item"];
        nama = item?.expand?.["nama_bmhp"]?.["nama_bmhp"] ?? nama;
        batch = item?.["no_batch"] || "-";
      } catch {
        nama = `${stokId} (baris stok tidak ditemukan)`;
      }
      hasil.push({ nama, batch, jumlah: Number(value[0]) || 0, signa: String(value[1] ?? "") });
    }
    return hasil;
  }

  /** @param {any} row */
  async function openEdit(row) {
    editTargetId = row.id;
    openEditModal = true;
    loadingEdit = true;
    editResep = [];
    try {
      const record = await pb.collection("data_berobat").getOne(row.id, {
        expand: "nama_pasien,nama_peresep,subunit,diagnosa",
      });
      editTanggal = String(record["tanggal_berobat"] ?? "").slice(0, 10);
      editPasienId = record["nama_pasien"] ?? "";
      editPeresepId = record["nama_peresep"] ?? "";
      editDiagnosaIds = Array.isArray(record["diagnosa"]) ? record["diagnosa"] : [];
      editSubunit = record.expand?.subunit?.["subunit"]?.toUpperCase() ?? "-";
      editResep = await loadResepDetail(
        Array.isArray(record["data_resep"]) ? record["data_resep"] : [],
      );
    } catch (e) {
      notify("error", "Gagal memuat data berobat", /** @type {Error} */ (e).message ?? "");
      openEditModal = false;
    } finally {
      loadingEdit = false;
    }
  }

  async function submitEdit() {
    const parsed = DataBerobatUpdateSchema.safeParse({
      tanggal_berobat: editTanggal,
      nama_pasien: editPasienId,
      nama_peresep: editPeresepId,
      diagnosa: editDiagnosaIds,
    });
    if (!parsed.success) {
      notify("error", parsed.error.issues[0].message);
      return;
    }

    savingEdit = true;
    try {
      await pb.collection("data_berobat").update(editTargetId, parsed.data);
      openEditModal = false;
      notify("success", "Data berobat berhasil diperbarui");
      await reload();
    } catch (e) {
      notify("error", "Gagal memperbarui data berobat", /** @type {Error} */ (e).message ?? "");
    } finally {
      savingEdit = false;
    }
  }

  /** @param {any} row */
  function openDelete(row) {
    deleteTargetId = row.id;
    deleteTargetName = `${row.pasien} · ${row.tanggal_berobat}`;
    openDeleteModal = true;
  }

  async function submitDelete() {
    if (!deleteTargetId) {
      notify("error", "Target hapus tidak valid");
      return;
    }
    deleting = true;
    try {
      // Hook data_berobat mengembalikan stok resep ke baris batch asalnya.
      await pb.collection("data_berobat").delete(deleteTargetId);
      openDeleteModal = false;
      deleteTargetId = "";
      deleteTargetName = "";
      notify("success", "Data berobat berhasil dihapus, stok resep dikembalikan");
      await reload();
    } catch (e) {
      notify("error", "Gagal menghapus data berobat", /** @type {Error} */ (e).message ?? "");
    } finally {
      deleting = false;
    }
  }

  onMount(() =>
    Promise.all([loadData(), loadOptions()]).finally(() => (loading = false)),
  );
</script>

<PageShell
  title="Data Berobat"
  subtitle="Kunjungan pasien beserta peresep. Resep tidak dapat diubah setelah disimpan."
>
  {#snippet actions()}
    <Button size="small" kind="primary" icon={Add} href="#/data_berobat/add">
      Tambah Data Berobat
    </Button>
  {/snippet}

  {#if loading}
    <DataTableSkeleton columns={7} rows={5} {headers} />
  {:else if error !== ""}
    <ErrorState message="Gagal memuat data berobat" description={error} onRetry={reload} />
  {:else}
    <DataTable
      size="short"
      {headers}
      {rows}
      zebra
      sortable
      bind:sortKey
      bind:sortDirection
      on:sort={onSort}
    >
      <div class="data-toolbar">
        <Toolbar>
          <ToolbarContent>
            <ToolbarSearch
              bind:value={searchTerm}
              on:input={(/** @type {any} */ e) => onSearch(e.target?.value ?? "")}
              on:clear={() => onSearch("")}
              placeholder="Cari nama pasien"
              persistent
            />
            <div class="date-range">
              <DatePicker
                datePickerType="single"
                locale={Indonesian}
                dateFormat="Y-m-d"
                bind:value={startDate}
                on:change={(/** @type {any} */ e) => onDateChange("start", e)}
              >
                <DatePickerInput
                  labelText="Dari tanggal"
                  hideLabel
                  placeholder="Dari (yyyy-mm-dd)"
                  size="sm"
                />
              </DatePicker>
              <DatePicker
                datePickerType="single"
                locale={Indonesian}
                dateFormat="Y-m-d"
                bind:value={endDate}
                on:change={(/** @type {any} */ e) => onDateChange("end", e)}
              >
                <DatePickerInput
                  labelText="Sampai tanggal"
                  hideLabel
                  placeholder="Sampai (yyyy-mm-dd)"
                  size="sm"
                />
              </DatePicker>
            </div>
            {#if searchTerm.trim() !== "" || startDate !== "" || endDate !== ""}
              <Button size="small" kind="ghost" on:click={resetFilters}>Reset filter</Button>
            {/if}
            <Button
              icon={Renew}
              iconDescription="Reload Data"
              tooltipPosition="top"
              disabled={reloading}
              on:click={reload}
            />
          </ToolbarContent>
        </Toolbar>
      </div>
      <svelte:fragment slot="cell" let:row let:cell>
        {#if cell.key === "subunit"}
          <Tag size="sm" type="gray">{String(cell.value).toUpperCase()}</Tag>
        {:else if cell.key === "resep"}
          {cell.value} item
        {:else if cell.key === "actions"}
          <Button
            size="small"
            kind="ghost"
            icon={Edit}
            iconDescription={`Edit data berobat ${row.pasien}`}
            tooltipPosition="left"
            on:click={() => openEdit(row)}
          />
          <Button
            size="small"
            kind="ghost"
            icon={TrashCan}
            iconDescription={`Hapus data berobat ${row.pasien}`}
            tooltipPosition="right"
            on:click={() => openDelete(row)}
          />
        {:else}
          {cell.value}
        {/if}
      </svelte:fragment>
    </DataTable>

    {#if dateRangeError !== ""}
      <p class="filter-error">{dateRangeError}</p>
    {/if}

    {#if totalItems === 0}
      <EmptyState
        title={searchTerm.trim() !== "" || startDate !== "" || endDate !== ""
          ? "Tidak ada hasil"
          : "Belum ada data berobat"}
        description={searchTerm.trim() !== "" || startDate !== "" || endDate !== ""
          ? "Tidak ada kunjungan yang cocok dengan pencarian nama pasien dan rentang tanggal."
          : "Catat kunjungan pasien lewat tombol Tambah Data Berobat."}
        actionLabel={searchTerm.trim() !== "" || startDate !== "" || endDate !== ""
          ? "Hapus filter"
          : "Tambah Data Berobat"}
        onAction={searchTerm.trim() !== "" || startDate !== "" || endDate !== ""
          ? resetFilters
          : () => (window.location.hash = "#/data_berobat/add")}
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

<Modal
  bind:open={openEditModal}
  primaryButtonText={savingEdit ? "Menyimpan..." : "Simpan"}
  secondaryButtonText="Batal"
  on:click:button--primary={submitEdit}
  on:click:button--secondary={() => (openEditModal = false)}
>
  <div class="form-stack">
    {#if loadingEdit}
      <Text size="sm">Memuat data...</Text>
    {:else}
      <DatePicker
        datePickerType="single"
        locale={Indonesian}
        dateFormat="Y-m-d"
        bind:value={editTanggal}
      >
        <DatePickerInput labelText="Tanggal Berobat" placeholder="yyyy-mm-dd" />
      </DatePicker>
      <Select labelText="Nama Pasien" bind:selected={editPasienId}>
        <SelectItem value="" text="Pilih pasien..." />
        {#each pasienOptions as option (option.id)}
          <SelectItem value={option.id} text={option.text} />
        {/each}
      </Select>
      <Select labelText="Nama Peresep" bind:selected={editPeresepId}>
        <SelectItem value="" text="Pilih peresep..." />
        {#each peresepOptions as option (option.id)}
          <SelectItem value={option.id} text={option.text} />
        {/each}
      </Select>
      <MultiSelect
        labelText="Diagnosa"
        label="Pilih diagnosa"
        items={diagnosaOptions}
        bind:selectedIds={editDiagnosaIds}
      />
      <div class="form-stack__readonly">
        <Text size="sm">Subunit: {editSubunit}</Text>
        <Text size="sm">
          Resep ({editResep.length} item) — jumlah dan signa tidak dapat diubah. Hapus lalu catat
          ulang kunjungan bila resep salah.
        </Text>
        {#if editResep.length > 0}
          <ul class="resep-detail">
            {#each editResep as item (item.nama + item.batch)}
              <li>
                {item.nama} · batch {item.batch} · {item.jumlah}x
                {#if item.signa !== ""}· signa {item.signa}{/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  </div>
</Modal>

<Modal
  bind:open={openDeleteModal}
  danger
  primaryButtonText={deleting ? "Menghapus..." : "Ya, hapus"}
  secondaryButtonText="Tidak"
  on:click:button--primary={submitDelete}
  on:click:button--secondary={() => (openDeleteModal = false)}
>
  <p>Yakin ingin menghapus data berobat "{deleteTargetName}"?</p>
  <p>Stok resep akan dikembalikan ke baris batch asalnya.</p>
</Modal>

<style>
  /* Toolbar dibiarkan membungkus karena filter tanggal menambah lebar. */
  .data-toolbar :global(.bx--table-toolbar) {
    height: auto;
    min-height: 2rem;
  }

  .data-toolbar :global(.bx--toolbar-content) {
    flex-wrap: wrap;
    height: auto !important;
    row-gap: 0.5rem;
    padding-block: 0.25rem;
  }

  .data-toolbar :global(.bx--toolbar-search-container-persistent) {
    flex: 0 1 16rem;
    min-width: 0;
  }

  .date-range {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.5rem;
  }

  .date-range :global(.bx--date-picker__input) {
    width: 10.5rem;
  }

  /* flatpickr "static" selebar 315px; rata kanan agar tidak melebarkan halaman. */
  .date-range :global(.flatpickr-calendar.static) {
    left: auto !important;
    right: 0 !important;
  }

  .filter-error {
    margin: 0.5rem 0 0;
    font-size: 0.875rem;
    line-height: 1.25rem;
    color: var(--cds-text-error, #da1e28);
  }

  .form-stack {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .form-stack__readonly {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .resep-detail {
    margin: 0;
    padding-inline-start: 1.25rem;
    font-size: 0.875rem;
    line-height: 1.25rem;
    color: var(--cds-text-primary, #161616);
  }
</style>
