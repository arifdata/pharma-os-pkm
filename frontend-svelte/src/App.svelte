<script>
  import Router from "svelte-spa-router";
  import "carbon-components-svelte/css/all.css";
  import routes from "./routes";

  import {
    Content,
    Header,
    HeaderUtilities,
    HeaderGlobalAction,
    SideNav,
    SideNavDivider,
    SideNavItems,
    SideNavLink,
    SideNavMenu,
    SideNavMenuItem,
    SkipToContent,
    Modal,
    TextInput,
    PasswordInput,
    NotificationQueue,
  } from "carbon-components-svelte";
  import {
    Home,
    Contrast,
    Medication,
    User,
    Logout,
    Login,
    LockedAndBlocked,
  } from "carbon-icons-svelte";

  import { getAuthState, login, logout } from "./pb/client.svelte";
  import { notif } from "./lib/notif.svelte";

  const themes = ["white", "g10", "g80", "g90", "g100"];

  let auth = $state(getAuthState());
  let theme = $state("g90");
  let isSideNavOpen = $state(false);
  let openModal = $state(false);
  let openLogoutModal = $state(false);

  function confirmLogout() {
    openLogoutModal = false;
    logout();
    notif.add({
      kind: "success",
      title: "Berhasil Logout. Menu dikunci.",
      timeout: 3000,
    });
  }

  let email = $state(localStorage.getItem("isianEmail") ?? "");
  let password = $state(localStorage.getItem("isianPass") ?? "");

  $effect(() => { document.documentElement.setAttribute("theme", theme); });
</script>

<Header companyName="PharmaOS" platformName="PKM" href="#/" bind:isSideNavOpen>
  <svelte:fragment slot="skipToContent"><SkipToContent /></svelte:fragment>

  <HeaderUtilities>
    {#if auth.isLoggedIn}
      <HeaderGlobalAction
        iconDescription={"Logout"}
        tooltipAlignment="end"
        icon={Logout}
        on:click={() => { openLogoutModal = true }}
      />
    {:else}
      <HeaderGlobalAction
        iconDescription="Login"
        tooltipAlignment="start"
        icon={Login}
        on:click={() => { openModal = !openModal }}
      />
    {/if}
    <HeaderGlobalAction
      iconDescription="Switch Theme"
      tooltipAlignment="end"
      icon={Contrast}
      on:click={() => { theme = themes[(themes.indexOf(theme) + 1) % themes.length]; }}
    />
  </HeaderUtilities>
</Header>

<NotificationQueue bind:this={notif.ref} position="bottom-right" />

<SideNav bind:isOpen={isSideNavOpen}>
  <SideNavItems>
    {#if auth.isLoggedIn}
      <SideNavLink text="Home" href="#/" icon={Home} />
      <SideNavMenu text="Data Klinis" expanded={true} icon={User}>
        <SideNavMenuItem href="#/data_pasien" text="Data Pasien" />
        <SideNavMenuItem href="#/data_peresep" text="Data Peresep" />
        <SideNavMenuItem href="#/data_diagnosa" text="Data Diagnosa" />
        <SideNavMenuItem href="#/data_berobat" text="Data Berobat" />
        <SideNavMenuItem href="#/data_berobat/add" text="Tambah Data Berobat" />
      </SideNavMenu>
      <SideNavMenu text="Farmasi" expanded={true} icon={Medication}>
        <SideNavMenuItem href="#/masterbmhp" text="Master BMHP" />
        <SideNavDivider />
        <SideNavMenuItem href="#/stok_gudang" text="Stok Gudang" />
        <SideNavMenuItem href="#/penerimaan_gudang" text="Penerimaan Gudang" />
        <SideNavMenuItem href="#/distribusi_gudang" text="Distribusi Gudang" />
        <SideNavDivider />
        <SideNavMenuItem href="#/stok_subunit" text="Stok Subunit" />
      </SideNavMenu>
      <SideNavDivider />
      <SideNavLink text="Testing Page" href="#/testing"/>
    {:else}
      <SideNavLink text="Menu Dikunci" on:click={() => { openModal = true }} icon={LockedAndBlocked} />
    {/if}
  </SideNavItems>
</SideNav>

<Content>
  {#if auth.isLoggedIn}
    <Router {routes} />
  {:else}
    <div class="locked-message">
      <h3>Menu terkunci</h3>
      <p>Login dengan akun superuser untuk mengakses aplikasi.</p>
    </div>
  {/if}
</Content>

<Modal
  bind:open={openLogoutModal}
  size="xs"
  danger
  primaryButtonText="Logout"
  secondaryButtonText="Batal"
  on:click:button--primary={confirmLogout}
  on:click:button--secondary={() => (openLogoutModal = false)}
>
  <p>Yakin ingin logout? Menu akan dikunci sampai login lagi.</p>
</Modal>

<Modal
  bind:open={openModal}
  primaryButtonText="Confirm"
  secondaryButtonText="Cancel"
  on:click:button--primary={() => {
    localStorage.setItem("isianEmail", email);
    localStorage.setItem("isianPass", password);
    login(email, password)
      .then(() => notif.add({
        kind: "success",
        title: "Berhasil Login. Menu dibuka.",
        timeout: 3000,
      }))
      .catch(() => notif.add({
        kind: "error",
        title: "Gagal Login",
        subtitle: "Harus menggunakan akun superuser.",
        timeout: 3000,
        position: "bottom-right",
      }));
    openModal = false;
  }}
  on:click:button--secondary={() => (openModal = false)}
  on:open
  on:close
  on:submit
>
  <p>Login menggunakan superuser.</p>
  <TextInput bind:value={email} labelText="Email" placeholder="Masukkan email..." required />
  <PasswordInput bind:value={password} labelText="Password" placeholder="Masukkan password..." required/>
</Modal>

<style>
  .locked-message {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 60vh;
    gap: 0.5rem;
  }
</style>
