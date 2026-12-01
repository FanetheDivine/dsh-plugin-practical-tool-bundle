/**
 * 预设行桥接：把 dsh-bash-native 的默认执行器插件作为本包子路径导出。
 * 预设子行只命名本包，运行时依赖由本包解析，版本由 dependencies 锁定。
 */

export { default } from 'dsh-bash-native';
