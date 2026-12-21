<template>
  <div class="portal">
    <section class="hero">
      <div class="shell">
        <div class="hero-copy">
          <p class="kicker">PERSONAL ARCHIVES · {{ new Date().getFullYear() }}</p>
          <h1 class="headline">Small days, kept.</h1>
          <p class="hero-zh">每个人的生活点滴，都值得一个自己的小站。</p>
          <div class="hero-actions">
            <a class="btn" href="/admin">登录后台，管理我的站点 <span aria-hidden="true">→</span></a>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hero { min-height: calc(100vh - var(--header-h)); display: flex; align-items: center; padding: 6vh 0 10vh; }
.hero-copy { max-width: 620px; }
.headline { font: italic 400 clamp(48px, 7.4vw, 104px) / 1.02 var(--serif); letter-spacing: -.025em; }
.hero-zh { margin-top: 20px; font: 400 clamp(15px, 1.6vw, 19px) / 1.8 var(--cn); color: var(--sea); letter-spacing: .12em; }
.hero-actions { margin-top: 38px; display: flex; gap: 14px; flex-wrap: wrap; }
@media (max-width: 760px) { .hero { align-items: flex-end; padding-top: 52vh; min-height: 100vh; } }
</style>
