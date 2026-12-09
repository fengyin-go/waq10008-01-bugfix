<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">档案编目台</h1>
      <nav class="nav-list">
        <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" class="nav-item">
          {{ item.label }}
        </RouterLink>
      </nav>
      <nav class="nav-list bulletin-portal" aria-label="档案简报入口">
        <a class="nav-item" href="/desk.html" data-testid="sidebar-desk-link">档案简报编辑台</a>
        <a class="nav-item" href="/bulletin.html" data-testid="sidebar-bulletin-link">公开简报</a>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">档案部门编目历史文献，核对全宗与案卷编号后保存可重新打开。</span>
      </header>
      <RouterView :key="$route.path" />
    </main>
  </div>
</template>

<script setup lang="ts">
const navItems = [{ label: "运营概览", path: "/" }, { label: "全宗记录", path: "/fonds" }, { label: "案卷系列", path: "/series" }, { label: "文件清册", path: "/fileinv" }, { label: "档案条目", path: "/item" }, { label: "保护记录", path: "/conservation" }, { label: "数字化批次", path: "/digitize" }, { label: "检索工具", path: "/findingaid" }, { label: "规范记录", path: "/authority" }, { label: "移交登记", path: "/accession" }, { label: "解密审查", path: "/declassify" }, { label: "保管期限", path: "/retention" }, { label: "调档记录", path: "/transfer" }, { label: "阅览申请", path: "/readingroom" }, { label: "复制登记", path: "/reproduction" }, { label: "状况评估", path: "/condition" }, { label: "库房位置", path: "/storage" }, { label: "防灾预案", path: "/disaster" }, { label: "年度统计", path: "/statistics" }]
</script>
