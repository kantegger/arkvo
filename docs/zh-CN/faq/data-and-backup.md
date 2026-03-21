---
title: 数据与备份
summary: 数据存储位置和备份方法
---

## 数据存在哪里

Arkvo 的所有数据存储在本地：

| 内容 | 位置 |
|------|------|
| 数据库 | `%APPDATA%\Arkvo\db` |
| 配置 | `%APPDATA%\Arkvo\` |
| 认证密钥 | `%APPDATA%\Arkvo\secrets\` |

你的数据完全在你自己的电脑上，不会上传到任何云服务。

## 备份

### 手动备份

1. 关闭 Arkvo
2. 复制整个 `%APPDATA%\Arkvo` 目录到安全位置
3. 重新启动 Arkvo

### 恢复备份

1. 关闭 Arkvo
2. 用备份替换 `%APPDATA%\Arkvo` 目录
3. 重新启动 Arkvo

## 重置数据

如果需要完全重新开始：

1. 关闭 Arkvo
2. 删除 `%APPDATA%\Arkvo` 目录
3. 重新启动 Arkvo，会自动初始化全新数据库

**注意：** 这会删除所有公司、Agent、任务和历史数据，且无法恢复。

## 升级版本

安装新版本时，Arkvo 会自动迁移数据库结构。你的数据会被保留。

如果升级后遇到问题，参阅 [安装问题](installation) 页面。
