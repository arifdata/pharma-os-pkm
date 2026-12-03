<script>
  import { onMount } from "svelte";
  import {
    Button,
    DatePicker,
    DatePickerInput,
    NumberInput,
    SearchMenu,
    SearchMenuItem,
    Select,
    SelectItem,
    Tag,
    Text,
    TextInput,
  } from "carbon-components-svelte";
  import { Indonesian } from "flatpickr/dist/l10n/id";
  import { Save, TrashCan } from "carbon-icons-svelte";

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

  // --- resep (item dari stok subunit terpilih) ---
  /**
   * @typedef {{ id: string, nama: string, no_batch: string, tersedia: number, jumlah: number, signa: string }} ResepItem
   */
  /** @type {ResepItem[]} */
  let resepItems = $state([]);
  let resepQuery = $state("");
  /** @type {{ id: string, label: string, meta: string, no_batch: string, tersedia: number }[]} */
  let resepResults = $state([]);
  let resepLoading = $state(false);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let resepDebounce;
  let resepRequestId = 0;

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

  /**
   * Cari item yang punya stok aktif di subunit terpilih, lalu gabungkan stok
   * dari semua barisnya (satu item bisa berasal dari beberapa distribusi).
   * @param {string} query
   */
  async function searchResep(query) {
    const requestId = ++resepRequestId;
    resepLoading = true;
    try {
      const records = await pb.collection("stok_subunit").getFullList({
        filter: pb.filter(
          "is_active = true && subunit = {:subunit} && item.nama_bmhp.nama_bmhp ~ {:q}",
          { subunit: subunitId, q: query },
        ),
        expand: "item,item.nama_bmhp",
        sort: "created",
      });
      if (requestId !== resepRequestId) return;

      /** @type {Map<string, { id: string, nama: string, no_batch: string, tersedia: number }>} */
      const map = new Map();
      for (const r of records) {
        const item = r.expand?.item;
        if (!item) continue;
        const entry = map.get(item.id) ?? {
          id: item.id,
          nama: item.expand?.nama_bmhp?.nama_bmhp ?? "-",
          no_batch: item.no_batch ?? "-",
          tersedia: 0,
        };
        entry.tersedia += Number(r.jumlah ?? 0);
        map.set(item.id, entry);
      }

      resepResults = [...map.values()]
        .filter((r) => r.tersedia > 0 && !resepItems.some((i) => i.id === r.id))
        .map((r) => ({
          id: r.id,
          label: r.nama,
          meta: `Batch ${r.no_batch} · Stok ${r.tersedia}`,
          no_batch: r.no_batch,
          tersedia: r.tersedia,
        }));
    } catch (e) {
      if (requestId !== resepRequestId) return;
      resepResults = [];
      notif.add({
        kind: "error",
        title: "Gagal memuat stok subunit",
        subtitle: /** @type {Error} */ (e).message ?? "",
        timeout: 3000,
      });
    } finally {
      if (requestId === resepRequestId) resepLoading = false;
    }
  }

  /** @param {string} query */
  function onResepSearch(query) {
    resepQuery = query;
    clearTimeout(resepDebounce);
    const q = query.trim();
    if (q === "" || subunitId === "") {
      resepResults = [];
      resepLoading = false;
      return;
    }
    resepDebounce = setTimeout(() => {
      void searchResep(q);
    }, 250);
  }

  /** @param {string} id */
  function onResepSelect(id) {
    const picked = resepResults.find((r) => r.id === id);
    if (picked && !resepItems.some((i) => i.id === picked.id)) {
      resepItems = [
        ...resepItems,
        {
          id: picked.id,
          nama: picked.label,
          no_batch: picked.no_batch,
          tersedia: picked.tersedia,
          jumlah: 1,
          signa: "",
        },
      ];
    }
    resepQuery = "";
    resepResults = [];
  }

  /** @param {string} id */
  function removeResep(id) {
    resepItems = resepItems.filter((i) => i.id !== id);
  }

  /**
   * Stok resep terikat subunit, jadi pilihan dikosongkan saat subunit berganti.
   * @param {string} value
   */
  function onSubunitChange(value) {
    subunitId = value;
    resepItems = [];
    resepQuery = "";
    resepResults = [];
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
    resepItems = [];
    resepQuery = "";
    resepResults = [];
  }

  async function submit() {
    for (const item of resepItems) {
      const jumlah = Number(item.jumlah);
      if (!(jumlah > 0) || jumlah > item.tersedia) {
        notif.add({
          kind: "error",
          title: `Jumlah ${item.nama} harus antara 1 dan stok tersedia (${item.tersedia})`,
          timeout: 3000,
        });
        return;
      }
      if (item.signa.trim() === "") {
        notif.add({
          kind: "error",
          title: `Signa ${item.nama} belum diisi`,
          timeout: 3000,
        });
        return;
      }
    }

    const parsed = DataBerobatSchema.safeParse({
      tanggal_berobat: tanggalBerobat,
      nama_pasien: pasien?.id ?? "",
      nama_peresep: peresep?.id ?? "",
      diagnosa: diagnosaList.map((d) => d.id),
      subunit: subunitId,
      data_resep: resepItems.map((item) => ({
        [item.id]: [Number(item.jumlah), item.signa.trim()],
      })),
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
      // Hook data_berobat memotong stok_subunit secara atomik; kegagalan di
      // sini berarti tidak ada stok yang terpotong.
      await pb.collection("data_berobat").create(parsed.data);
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
      <Select
        labelText="Subunit"
        bind:selected={subunitId}
        on:change={(/** @type {any} */ e) => onSubunitChange(e.target?.value ?? "")}
      >
        <SelectItem value="" text="Pilih subunit..." />
        {#each subunits as item (item.id)}
          <SelectItem value={item.id} text={item.subunit.toUpperCase()} />
        {/each}
      </Select>
    </div>

    <div class="field field--wide">
      <div class="field__label">Resep</div>
      {#if subunitId === ""}
        <Text size="sm" class="field__hint">
          Pilih subunit dulu — stok resep diambil dari stok subunit terpilih.
        </Text>
      {:else}
        <SearchMenu
          placeholder="Ketik nama item untuk menambah resep..."
          value={resepQuery}
          shouldFilter={false}
          loading={resepLoading}
          on:input={(/** @type {any} */ e) => onResepSearch(e.target?.value ?? "")}
          on:select={(/** @type {any} */ e) => onResepSelect(e.detail.value)}
          on:clear={() => onResepSearch("")}
        >
          {#each resepResults as item (item.id)}
            <SearchMenuItem text={item.label} value={item.id}>
              <div class="suggestion">
                <span class="suggestion__label">{item.label}</span>
                <span class="suggestion__meta">{item.meta}</span>
              </div>
            </SearchMenuItem>
          {/each}
          <div slot="noResults" class="field__hint">Ketik nama item untuk mencari stok subunit</div>
        </SearchMenu>

        {#if resepItems.length === 0}
          <Text size="sm" class="field__hint">Belum ada item resep dipilih.</Text>
        {:else}
          <div class="resep-list">
            {#each resepItems as item (item.id)}
              <div class="resep-item">
                <div class="resep-item__info">
                  <div class="resep-item__nama">{item.nama}</div>
                  <div class="field__hint">
                    Batch {item.no_batch} · Stok tersedia {item.tersedia}
                  </div>
                </div>
                <div class="resep-item__field">
                  <NumberInput
                    labelText={`Jumlah ${item.nama}`}
                    hideLabel
                    size="sm"
                    min={1}
                    max={item.tersedia}
                    bind:value={item.jumlah}
                    invalidText="Jumlah harus antara 1 dan stok tersedia"
                  />
                </div>
                <div class="resep-item__field resep-item__field--signa">
                  <TextInput
                    labelText={`Signa ${item.nama}`}
                    hideLabel
                    size="sm"
                    placeholder="Signa, mis. 3x1"
                    bind:value={item.signa}
                  />
                </div>
                <Button
                  size="small"
                  kind="ghost"
                  icon={TrashCan}
                  iconDescription={`Hapus ${item.nama}`}
                  on:click={() => removeResep(item.id)}
                />
              </div>
            {/each}
          </div>
        {/if}
      {/if}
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

  .resep-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .resep-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    background-color: var(--cds-layer-01, #f4f4f4);
  }

  .resep-item__info {
    flex: 1 1 auto;
    min-width: 0;
  }

  .resep-item__nama {
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.25rem;
    color: var(--cds-text-primary, #161616);
  }

  .resep-item__field {
    flex: 0 0 6.5rem;
    min-width: 0;
  }

  .resep-item__field--signa {
    flex: 0 0 8rem;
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
