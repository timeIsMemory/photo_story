/**
 * 多用户:一个域名下有很多人的站点。
 *   /                入口页(portal),只有介绍和后台入口,不列出任何站点
 *   /u/<用户名>/…    某个人的站点(首页、时光轴、相册……)
 *
 * 从入口页进入某个人的站点用整页跳转(<a href>),站点内部的切换仍是单页应用的无刷新切换。
 * 所以“现在是谁的站点”在页面加载时就确定了,整个 data.ts 的内容也就按这个人加载一次。
 * 路由用 createWebHistory('/u/<用户名>') 做 base,站点里所有的 `/timeline`、`/albums` 链接都不用改。
 */
const m = /^\/u\/([A-Za-z0-9][A-Za-z0-9_-]{1,23})(?:\/|$)/.exec(location.pathname)

/** 当前站点的用户名(小写);空串表示在入口页 */
export const siteUser = m ? m[1].toLowerCase() : ''
/** 路由 base:'/u/alice' 或 '' */
export const siteBase = m ? `/u/${m[1]}` : ''
