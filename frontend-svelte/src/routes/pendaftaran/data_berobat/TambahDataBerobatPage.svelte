<script>
  import { onMount } from "svelte";
  import {
    Button,
    DatePicker,
    DatePickerInput,
    SearchMenu,
    SearchMenuItem,
    Select,
    SelectItem,
    Tag,
    Text,
  } from "carbon-components-svelte";
  import { Indonesian } from "flatpickr/dist/l10n/id";
  import { Save } from "carbon-icons-svelte";

  import { pb } from "../../../pb/client.svelte";
  import PageShell from "../../../lib/PageShell.svelte";
  import { notif } from "../../../lib/notif.svelte";
  import { DataBerobatSchema } from "../../../validation-schema";

  /**
   * @typedef {{ id: string, label: string, meta?: string, record?: any }} Option
   */

  /** Tanggal hari ini (YYYY-MM-DD) untuk nilai awal datepicker. */
  function todayISO() {
    const now = new Date();
    const pad = (/** @type {number} */ n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  /** @param {any} value */
  function toDateInput(value) {
    if (!value) return "";
    return String(value).slice(0, 10);
  }

  /**
   * Selisih bulan penuh antara tanggal lahir dan sekarang, format "XX Tahun XX Bulan".
   * @param {string} tanggalLahir format YYYY-MM-DD
   * @returns {string}
   */
  function hitungUmur(tanggalLahir) {
    if (!tanggalLahir) return "-";
    const lahir = new Date(`${toDateInput(tanggalLahir)}T00:00:00`);
    if (Number.isNaN(lahir.getTime())) return "-";

    const now = new Date();
    let totalBulan =
      (now.getFullYear() - lahir.getFullYear()) * 12 +
      (now.getMonth() - lahir.getMonth());
    // bulan berjalan belum penuh kalau tanggal sekarang < tanggal lahir
    if (now.getDate() < lahir.getDate()) totalBulan -= 1;
    if (totalBulan < 0) totalBulan = 0;

    const tahun = Math.floor(totalBulan / 12);
    const bulan = totalBulan % 12;
    return `${tahun} Tahun ${bulan} Bulan`;
  }

  // --- tanggal berobat ---
  let tanggalBerobat = $state(todayISO());

  // --- nama pasien (search server-side) ---
  /** @type {Option | null} */
  let pasien = $state(null);
  let pasienQuery = $state("");
  /** @type {Option[]} */
  let pasienResults = $state([]);
  let pasienLoading = $state(false);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let pasienDebounce;
  let pasienRequestId = 0;

  // --- nama peresep (search server-side) ---
  /** @type {Option | null} */
  let peresep = $state(null);
  let peresepQuery = $state("");
  /** @type {Option[]} */
  let peresepResults = $state([]);
  let peresepLoading = $state(false);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let peresepDebounce;
  let peresepRequestId = 0;

  // --- diagnosa (multi nilai, search server-side) ---
  /** @type {Option[]} */
  let diagnosaList = $state([]);
  let diagnosaQuery = $state("");
  /** @type {Option[]} */
  let diagnosaResults = $state([]);
  let diagnosaLoading = $state(false);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let diagnosaDebounce;
  let diagnosaRequestId = 0;

  // --- subunit (dropdown, hanya yang aktif) ---
  /** @type {{ id: string, subunit: string }[]} */
  let subunits = $state([]);
  let subunitId = $state("");

  let submitting = $state(false);

  /**
   * Cari record pada koleksi tujuan berdasarkan satu field teks.
   *
   * @param {string} collection
   * @param {string} field
   * @param {string} query
   * @param {(record: any) => string} toLabel
   * @returns {Promise<Option[] | null>} `null` kalau request gagal
   */
  async function searchRecords(collection, field, query, toLabel) {
    try {
      const result = await pb.collection(collection).getList(1, 20, {
        filter: pb.filter(`${field} ~ {:q}`, { q: query }),
        sort: field,
      });
      return result.items.map((/** @type {any} */ r) => ({ id: r.id, label: toLabel(r), record: r }));
    } catch (e) {
      console.error(`Gagal mencari ${collection}:`, e);
      return null;
    }
  }

  /** @param {string} query */
  function onPasienSearch(query) {
    pasienQuery = query;
    clearTimeout(pasienDebounce);
    const q = query.trim();
    if (q === "") {
      pasienResults = [];
      pasienLoading = false;
      return;
    }
    pasienDebounce = setTimeout(async () => {
      const requestId = ++pasienRequestId;
      pasienLoading = true;
      const records = await searchRecords(
        "data_pasien",
        "nama_pasien",
        q,
        (/** @type {any} */ r) => `${r.nama_pasien.toUpperCase()} · ${r.nomor_kartu}`,
      );
      if (requestId !== pasienRequestId) return;
      pasienResults = (records ?? []).map((option) => {
        const r = option.record;
        return {
          ...option,
          meta: `Usia ${hitungUmur(r.tanggal_lahir)} · ${r.alamat}`,
        };
      });
      pasienLoading = false;
    }, 250);
  }

  /** @param {string} id */
  function onPasienSelect(id) {
    const picked = pasienResults.find((r) => r.id === id);
    if (picked) pasien = picked;
    pasienQuery = "";
    pasienResults = [];
  }

  function clearPasien() {
    pasien = null;
    pasienQuery = "";
    pasienResults = [];
  }

  /** @param {string} query */
  function onPeresepSearch(query) {
    peresepQuery = query;
    clearTimeout(peresepDebounce);
    const q = query.trim();
    if (q === "") {
      peresepResults = [];
      peresepLoading = false;
      return;
    }
    peresepDebounce = setTimeout(async () => {
      const requestId = ++peresepRequestId;
      peresepLoading = true;
      const records = await searchRecords(
        "data_peresep",
        "nama_peresep",
        q,
        (/** @type {any} */ r) => r.nama_peresep.toUpperCase(),
      );
      if (requestId !== peresepRequestId) return;
      peresepResults = records ?? [];
      peresepLoading = false;
    }, 250);
  }

  /** @param {string} id */
  function onPeresepSelect(id) {
    const picked = peresepResults.find((r) => r.id === id);
    if (picked) peresep = picked;
    peresepQuery = "";
    peresepResults = [];
  }

  function clearPeresep() {
    peresep = null;
    peresepQuery = "";
    peresepResults = [];
  }

  /** @param {string} query */
  function onDiagnosaSearch(query) {
    diagnosaQuery = query;
    clearTimeout(diagnosaDebounce);
    const q = query.trim();
    if (q === "") {
      diagnosaResults = [];
      diagnosaLoading = false;
      return;
    }
    diagnosaDebounce = setTimeout(async () => {
      const requestId = ++diagnosaRequestId;
      diagnosaLoading = true;
      const records = await searchRecords(
        "data_diagnosa",
        "nama_diagnosa",
        q,
        (/** @type {any} */ r) => r.nama_diagnosa,
      );
      if (requestId !== diagnosaRequestId) return;
      diagnosaResults = records ?? [];
      diagnosaLoading = false;
    }, 250);
  }

  /**
   * Tambah diagnosa terpilih ke daftar. Duplikat diabaikan.
   * @param {string} id
   */
  function onDiagnosaSelect(id) {
    const picked = diagnosaResults.find((r) => r.id === id);
    if (picked && !diagnosaList.some((d) => d.id === picked.id)) {
      diagnosaList = [...diagnosaList, picked];
    }
    diagnosaQuery = "";
    diagnosaResults = [];
  }

  /** @param {string} id */
  function removeDiagnosa(id) {
    diagnosaList = diagnosaList.filter((d) => d.id !== id);
  }

  /** @param {{ detail?: any }} event */
  function onDiagnosaTagClose(event) {
    const id = event.detail?.id ?? event.detail;
    if (typeof id === "string") removeDiagnosa(id);
  }

  async function loadSubunits() {
    try {
      const records = await pb.collection("subunits").getFullList({
        filter: "is_active = true",
        sort: "subunit",
      });
      subunits = records.map((/** @type {any} */ r) => ({ id: r.id, subunit: r.subunit }));
    } catch (e) {
      notif.add({
        kind: "error",
        title: "Gagal memuat subunit",
        subtitle: /** @type {Error} */ (e).message ?? "",
        timeout: 3000,
      });
    }
  }

  function resetForm() {
    tanggalBerobat = todayISO();
    clearPasien();
    clearPeresep();
    diagnosaList = [];
    diagnosaQuery = "";
    diagnosaResults = [];
    subunitId = "";
  }

  async function submit() {
    const parsed = DataBerobatSchema.safeParse({
      tanggal_berobat: tanggalBerobat,
      nama_pasien: pasien?.id ?? "",
      nama_peresep: peresep?.id ?? "",
      diagnosa: diagnosaList.map((d) => d.id),
      subunit: subunitId,
    });

    if (!parsed.success) {
      notif.add({
        kind: "error",
        title: parsed.error.issues[0].message,
        timeout: 3000,
      });
      return;
    }

    submitting = true;
    try {
      await pb.collection("data_berobat").create({
        ...parsed.data,
        // data_resep wajib terisi di koleksi; isi bentuk kosong dulu sampai
        // form resep dibuat di task berikutnya.
        data_resep: { items: [] },
      });
      notif.add({
        kind: "success",
        title: "Data berobat berhasil disimpan",
        timeout: 3000,
      });
      resetForm();
    } catch (e) {
      notif.add({
        kind: "error",
        title: "Gagal menyimpan data berobat",
        subtitle: /** @type {Error} */ (e).message ?? "",
        timeout: 3000,
      });
    } finally {
      submitting = false;
    }
  }

  onMount(() => {
    void loadSubunits();
  });
</script>

<PageShell
  title="Tambah Data Berobat"
  subtitle="Catat kunjungan pasien beserta peresep, diagnosa, dan subunit tujuan."
  backHref="#/"
>
  <form
    class="berobat-form"
    onsubmit={(/** @type {SubmitEvent} */ e) => {
      e.preventDefault();
      submit();
    }}
  >
    <div class="field">
      <DatePicker
        datePickerType="single"
        locale={Indonesian}
        dateFormat="Y-m-d"
        on:change
        bind:value={tanggalBerobat}
      >
        <DatePickerInput labelText="Tanggal Berobat" placeholder="yyyy-mm-dd" />
      </DatePicker>
    </div>

    <div class="field">
      <div class="field__label">Nama Pasien</div>
      <SearchMenu
        placeholder="Ketik untuk cari nama pasien..."
        value={pasienQuery}
        shouldFilter={false}
        loading={pasienLoading}
        on:input={(/** @type {any} */ e) => onPasienSearch(e.target?.value ?? "")}
        on:select={(/** @type {any} */ e) => onPasienSelect(e.detail.value)}
        on:clear={() => onPasienSearch("")}
      >
        {#each pasienResults as item (item.id)}
          <SearchMenuItem text={item.label} value={item.id}>
            <div class="suggestion">
              <span class="suggestion__label">{item.label}</span>
              {#if item.meta}
                <span class="suggestion__meta">{item.meta}</span>
              {/if}
            </div>
          </SearchMenuItem>
        {/each}
        <div slot="noResults" class="field__hint">Ketik nama pasien untuk mencari</div>
      </SearchMenu>
      {#if pasien}
        <div class="field__selection">
          <div>
            <Text size="sm">Dipilih: {pasien.label}</Text>
            {#if pasien.meta}
              <div class="field__hint">{pasien.meta}</div>
            {/if}
          </div>
          <Button size="small" kind="ghost" on:click={clearPasien}>Ganti</Button>
        </div>
      {/if}
    </div>

    <div class="field">
      <div class="field__label">Nama Peresep</div>
      <SearchMenu
        placeholder="Ketik untuk cari nama peresep..."
        value={peresepQuery}
        shouldFilter={false}
        loading={peresepLoading}
        on:input={(/** @type {any} */ e) => onPeresepSearch(e.target?.value ?? "")}
        on:select={(/** @type {any} */ e) => onPeresepSelect(e.detail.value)}
        on:clear={() => onPeresepSearch("")}
      >
        {#each peresepResults as item (item.id)}
          <SearchMenuItem text={item.label} value={item.id} />
        {/each}
        <div slot="noResults" class="field__hint">Ketik nama peresep untuk mencari</div>
      </SearchMenu>
      {#if peresep}
        <div class="field__selection">
          <Text size="sm">Dipilih: {peresep.label}</Text>
          <Button size="small" kind="ghost" on:click={clearPeresep}>Ganti</Button>
        </div>
      {/if}
    </div>

    <div class="field field--wide">
      <div class="field__label">Diagnosa</div>
      <SearchMenu
        placeholder="Ketik untuk cari diagnosa..."
        value={diagnosaQuery}
        shouldFilter={false}
        loading={diagnosaLoading}
        on:input={(/** @type {any} */ e) => onDiagnosaSearch(e.target?.value ?? "")}
        on:select={(/** @type {any} */ e) => onDiagnosaSelect(e.detail.value)}
        on:clear={() => onDiagnosaSearch("")}
      >
        {#each diagnosaResults as item (item.id)}
          <SearchMenuItem text={item.label} value={item.id} />
        {/each}
        <div slot="noResults" class="field__hint">Ketik nama diagnosa untuk mencari</div>
      </SearchMenu>
      {#if diagnosaList.length > 0}
        <div class="field__tags">
          {#each diagnosaList as item (item.id)}
            <Tag filter on:close={() => removeDiagnosa(item.id)} title={`Hapus ${item.label}`}>
              {item.label}
            </Tag>
          {/each}
        </div>
      {:else}
        <Text size="sm" class="field__hint">Belum ada diagnosa dipilih.</Text>
      {/if}
    </div>

    <div class="field">
      <Select labelText="Subunit" bind:selected={subunitId}>
        <SelectItem value="" text="Pilih subunit..." />
        {#each subunits as item (item.id)}
          <SelectItem value={item.id} text={item.subunit.toUpperCase()} />
        {/each}
      </Select>
    </div>

    <div class="berobat-form__actions">
      <Button type="submit" kind="primary" icon={Save} disabled={submitting}>
        {submitting ? "Menyimpan..." : "Simpan"}
      </Button>
      <Button kind="secondary" disabled={submitting} on:click={resetForm}>Reset</Button>
    </div>
  </form>
</PageShell>

<style>
  .berobat-form {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem 1.5rem;
    align-items: start;
    max-width: 60rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .field--wide {
    grid-column: 1 / -1;
  }

  .field__label {
    font-size: 0.75rem;
    line-height: 1rem;
    letter-spacing: 0.32px;
    color: var(--cds-text-secondary, #525252);
  }

  .field__hint {
    font-size: 0.75rem;
    line-height: 1rem;
    color: var(--cds-text-secondary, #525252);
  }

  .field__selection {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .field__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .suggestion {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }

  .suggestion__meta {
    font-size: 0.75rem;
    line-height: 1rem;
    color: var(--cds-text-secondary, #525252);
  }

  .berobat-form__actions {
    grid-column: 1 / -1;
    display: flex;
    gap: 0.5rem;
    padding-top: 0.5rem;
  }

  @media (max-width: 42rem) {
    .berobat-form {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
