# 设计：升级 Spring Boot 4

[← 返回索引](../README.md) · 对应条目：[阶段一实施记录](../05-roadmap.md#实施中发现留给后续的问题)里的"Flyway 版本偏旧"，[D2](../04-data-ops.md)（H2 跨版本升级） · 状态：**已实施（2026-11-28）**（决策见第 8 节，实施记录见第 9 节）

## 1. 目标

- 回到**有免费维护**的 Spring Boot 版本，之后能继续拿到 bug 修复和安全补丁。
- 消除启动时 Flyway 的警告："H2 2.3.232 is newer than this version of Flyway"。
- 顺带把 H2 升到修复了丢数据问题的版本。
- **对使用者完全无感**：界面、接口返回的 JSON、导出和备份的格式都不变；现有数据库和备份都能继续用；已登录的 token 继续有效。

**不在本期范围**：安全加固（个人自用，只保证登录、JWT、CORS 的行为和现在一样）；换数据库；升级 JDK（继续用 17，Boot 4 支持 17–27）；利用 Boot 4 的新功能。

## 2. 现状调研（2026-11-28）

### 2.1 Spring Boot 的维护期

| 版本 | 免费维护（OSS）截止 | 说明 |
|---|---|---|
| 3.4（**现在用的 3.4.4**） | 已于 2025-12-31 结束 | 3.4 的最后一个补丁是 3.4.13，我们还停在 3.4.4 |
| 3.5 | 已于 2026-06-30 结束 | **3.x 整条线都已经没有免费维护**，所以升到 3.5 没有意义 |
| 4.0 | 2026-12-31 | 一个月后结束 |
| 4.1（最新 4.1.3） | 2027-07-31 | 发布 5 个月，已有 3 个补丁版本 |
| 4.2（最新 4.2.0） | 2027-12-31 | 2026-11-19 刚发布 |

来源：[endoflife.date](https://endoflife.date/spring-boot)、Maven Central 上的 `spring-boot-dependencies` BOM。

### 2.2 依赖版本的变化

从各版本的 BOM 里取出的版本号：

| 依赖 | 3.4.4（现在） | 4.1.3 | 4.2.0 |
|---|---|---|---|
| Spring Framework | 6.2.5 | 7.0.11 | 7.1.0 |
| Spring Security | 6.4.4 | 7.1.3 | 7.2.0 |
| Hibernate | 6.6.11 | 7.4.15 | 7.4.15 |
| Jackson | 2.18.3 | **3.1.8**（另外仍管理 2.21.8） | **3.1.8**（另外仍管理 2.21.8） |
| Flyway | 10.20.1 | 12.4.0 | 12.11.0 |
| H2 | 2.3.232 | 2.4.240 | 2.5.252 |
| Tomcat | 10.1.39 | 11.0.27 | 11.0.27 |
| JUnit | 5.11.4 | 6.0.3 | 6.1.3 |

### 2.3 H2 数据库文件能不能直接用

- H2 2.3.x 有几个已知的丢数据问题（例如 [#4247](https://github.com/h2database/h2database/issues/4247) 压缩时丢失数据块），2.4.240 修复了它们。所以**升级 H2 本身就有价值**。
- 有的项目（例如 Magnolia）建议跨版本时先用旧版导出 SQL，再用新版导入。
- **本机实测**：用 2.3.232 建一个库（含 CLOB 和 DATE 列），2.4.240 和 2.5.252 都能直接打开并读出数据；新版写过的库，2.3.232 也能再打开。也就是说可以直接升级，出问题也能退回旧版本。这只是一个小测试库，实施时会用真实数据库的副本再验证一次（见第 5 节）。
- 退路已经有了：应用的整库备份（[D1](./backup-restore.md)）就是 H2 的 `SCRIPT` 导出加图片，正好是 H2 官方推荐的跨版本迁移方式。即使直接打开失败，也可以在新版本上从备份恢复。

### 2.4 代码受影响的地方

按 [Spring Boot 4.0 迁移指南](https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-4.0-Migration-Guide)逐项对照了代码：

| 方面 | 影响 | 改动量 |
|---|---|---|
| **Jackson 3** | Boot 4 自动配置的是 Jackson 3（包名从 `com.fasterxml.jackson` 改成 `tools.jackson`），服务里注入的 `ObjectMapper` 要换成 Jackson 3 的。注解（`@JsonAlias` 等）的包名不变 | 16 个文件（10 个主代码、6 个测试），主要是 import 和几个改名的方法（`asText` → `asString`，`JsonProcessingException` → `JacksonException`，后者不再是受检异常） |
| **Starter 拆分** | Flyway 需要改用 `spring-boot-starter-flyway`；`spring-boot-starter-web` 改名为 `spring-boot-starter-webmvc`；测试依赖改用各技术对应的 `-test` starter | 只改 `pom.xml` |
| **Hibernate 7** | 用到的专有功能很少：`@Formula`（做过次数等）、`@BatchSize`、`cb.function("LCASE")`、`hibernate.order_by.default_null_ordering` 配置 | 预计不用改，靠现有集成测试确认 |
| **Flyway 12** | 3 个 Java 迁移（V9、V10、V12）用的是 `BaseJavaMigration`，接口没有变化；`BackupService` 读取当前的 schema 版本 | 预计不用改 |
| **Spring Security 7** | 只有一个 `SecurityConfig`，已经是 lambda 写法 | 只改编译不过的地方，行为保持不变 |
| **测试** | 已经在用 `@MockitoBean`，没有用 `@MockBean`、`TestRestTemplate`、`MockMvc` | 只改依赖 |
| **JWT（jjwt）** | 最新的 jjwt 0.13.0 仍然只支持 Jackson 2。它在内部自己用 Jackson 2，和 Boot 的 Jackson 3 可以共存（迁移指南明确允许） | 见决策 U3 |
| **配置** | `application.yml` 里 `spring.jackson.default-property-inclusion` 等属性要确认是否改名 | 实施时临时加 `spring-boot-properties-migrator` 检查，完成后删掉 |
| **前端** | 不受影响 | 无 |

## 3. 方案

### 3.1 版本（见决策 U1）

默认升到 **4.2.0**，Java 保持 17。

- 4.2 的免费维护期最长（到 2027-12）。从 4.1 再升到 4.2 是小版本升级，工作量很小，但从 3.4 跨到 4.x 的工作量是一样的，一次到位更省事。
- 风险是 4.2.0 刚发布 9 天。对策：完整测试加端到端验证；如果遇到 4.2.0 本身的问题，退到 4.1.3（只改一个版本号）。

### 3.2 步骤

1. **pom.xml**：parent 改为 4.2.0；`spring-boot-starter-web` 改为 `spring-boot-starter-webmvc`；`flyway-core` 改为 `spring-boot-starter-flyway`；测试依赖改为 `spring-boot-starter-webmvc-test`、`spring-boot-starter-data-jpa-test`、`spring-boot-starter-security-test` 等；jjwt 升到 0.13.0。
2. **Jackson 3**：16 个文件改用 `tools.jackson`；配置 `spring.jackson.use-jackson2-defaults: true`，让接口输出和现在一致（见决策 U2）。
3. **编译和测试**：逐个修复编译错误和失败的用例，不改测试的预期结果。如果某个预期结果必须改，在实施记录里说明原因。
4. **配置检查**：临时加 `spring-boot-properties-migrator`，看启动日志里有没有改名或删除的属性，改完后把它删掉。
5. **文档**：更新 README 里的版本说明；在 [04-data-ops](../04-data-ops.md) 的 D2 后面补"实际做法"；写升级说明（见 3.3）。

### 3.3 你这边升级时要做的事（见决策 U4）

升级的提交合并后，在**重启 8088 的正式服务之前**：

1. 在设置页点一次 **"Download backup"**，把 zip 保存到别处。
2. 停掉服务（`stop-dev.cmd` 或 `stop-prod.cmd`），**确认没有残留的 java 进程**，再把 `backend\data` 整个目录复制一份，例如复制到 `backend\data-before-boot4`。
3. 用 `start-prod.cmd -Rebuild` 启动；开发模式下先在 `backend` 目录执行一次 `mvn.cmd clean`，再用 `start-dev.cmd` 启动。新版本会直接打开原来的数据库。
4. 如果有问题，按顺序处理：
   - 用复制的目录覆盖 `backend\data`，`git checkout` 回升级前的提交，就回到了原样。
   - 或者在新版本上用第 1 步的 zip，在设置页点"Restore from file…"恢复。

这些步骤已写进项目 README 的"Upgrading to Spring Boot 4"一节。

## 4. 界面

没有变化。

## 5. 测试

- **后端**：`mvn test` 现有的 100 个用例全部通过，测试的预期结果不改（除非有说明）。
- **前端**：没有改动，照常跑一遍 `vitest`、`tsc -b`、lint，确认不受影响。
- **接口输出对比**（重点，用来发现 Jackson 3 带来的差异）：
  - 用**同一份数据**，分别启动升级前（3.4.4）和升级后（4.2.0）的 jar。
  - 请求主要的接口：菜谱列表和详情、做菜记录、`/api/cooks`、周计划、购物清单、模板、设置、导入预览。
  - 逐字段比较返回的 JSON（忽略字段顺序）。日期格式、空值是否省略、数字格式都必须一致。
- **数据库兼容**：
  - 用 8088 正在用的数据库文件的**副本**，直接用新版本打开，确认菜谱、图片、做菜记录都在，没有触发新的迁移。
  - 用 `backend\data\backups` 里最近的一份自动备份，在新版本上从设置页恢复，确认恢复成功。
  - 新版本写过的副本，再用旧版本的 jar 打开，确认可以回退。
- **端到端**：在临时服务（后端 18088，前端 15173）上把主要流程点一遍：登录、列表、详情、编辑保存、上传图片、Cook Mode、记一笔、统计、周计划、购物清单、导入（粘贴 JSON）、备份下载和恢复。
- 确认启动日志里没有 Flyway 的 H2 版本警告。

## 6. 验收标准

- [x] 后端运行在 Spring Boot 4.2 上，所有测试通过，启动时没有 Flyway 的 H2 版本警告。（警告是通过调低一个日志级别去掉的，见第 9 节）
- [x] 主要接口的 JSON 输出与升级前一致。（只有三处有说明的差异，见第 9 节）
- [x] 真实数据库的副本可以直接打开，数据完整；从升级前的备份也能恢复；新版本写过的数据库可以退回旧版本打开。
- [x] 主要界面流程正常，前端代码不需要改动。
- [x] 升级说明写清楚了升级前的备份步骤和回退方法。

## 7. 备选方案

- **只升到 3.5.16**：改动最小（Jackson 等都不用动），但 3.5 已经没有免费维护，也解决不了 Flyway 警告的根本问题（3.5 管理的 Flyway 仍然偏旧）。不推荐。
- **用 `spring-boot-jackson2` 继续用 Jackson 2**：代码几乎不用改，但这个模块已经标记为过时，会在以后的版本里删除，只是把工作往后推。见决策 U2。

## 8. 决策记录

| # | 问题 | 结论（2026-11-28，均采用建议的默认做法） |
|---|---|---|
| U1 | 升到哪个版本 | **4.2.0**：免费维护到 2027-12，跨大版本的工作量和 4.1 一样。如果测试中发现是 4.2.0 本身的问题，就退到 **4.1.3**（维护到 2027-07） |
| U2 | Jackson 怎么处理 | **代码迁移到 Jackson 3**，并打开 `spring.jackson.use-jackson2-defaults`，让接口输出和现在一致（例如字段顺序、日期格式、基本类型遇到 null 时的处理）。不使用已经过时的 `spring-boot-jackson2` |
| U3 | JWT 库 | **jjwt 升到 0.13.0，继续用 `jjwt-jackson`**。它在内部使用 Jackson 2，和应用的 Jackson 3 互不影响；已经签发的 token 继续有效。另一种做法是换成 `jjwt-gson`，可以去掉 Jackson 2，但没有实际好处 |
| U4 | 现有数据库怎么升级 | **直接用新版本打开**（已实测可行，也能退回旧版本）。在升级说明里要求先点一次"Download backup"并复制 `backend\data` 目录。不做强制的导出再导入：步骤多，而且没有必要 |
| U5 | Spring Security | **只保证行为不变**（你已经确认不关心安全加固）：登录、30 天 token、CORS 和现在一样，只改编译不过的地方 |

## 9. 实施记录（2026-11-28）

### 验证

- **后端**：`mvn test` 共 101 个用例全部通过（新增 1 个），已有用例的预期结果都没有改。编译没有任何弃用警告，测试日志里也没有 Flyway 的 H2 警告。
  - 新增 `RecipeServiceIntegrationTest.stepIngredientsFollowRecipeOrder`：调整配料顺序后，步骤里引用的配料按菜谱顺序返回，而不是按 id 或加载顺序（见下表"步骤的配料顺序"）。
  - 为了不影响 8088 上从 `backend\target\classes` 运行的服务，所有构建都在临时目录里进行，没有动 `backend\target`。
- **前端**：没有改动。`tsc -b`、`npm run lint`、`npx vitest run`（133 个用例）都通过。
- **接口输出对比**：
  - 用 8088 正在用的真实数据库做了两份相同的副本。数据库文件被服务锁着，所以是通过 `AUTO_SERVER` 用 H2 的 `BACKUP TO` 在线取得的，这个操作只读。
  - 副本里的密码换成了已知值。分别用升级前的 jar（3.4.4）和升级后的 jar（4.2.0）启动，用两个账号请求了 60 个响应：菜谱列表（几种排序和筛选）、每道菜的详情和做菜记录、`/api/cooks`、周计划、购物清单、所有模板、设置、当前用户、导入预览（正确和错误的输入）、404、400、401、未登录。
  - 忽略字段顺序逐字段比较，只有下面三类差异，都在下表中说明：
    - 模板的时间戳：内置模板每次启动都会刷新，两次运行的时间不同。
    - 错误响应少了 `type` 和 `instance` 两个字段。
    - 步骤的 `usedIngredientIds` 顺序。
  - 日期格式、空值省略、数字格式、分页结构都完全一致。
- **数据库兼容**：
  - 新版本**直接打开**真实数据库的副本（H2 2.3 写的，schema 在 V12），补跑了 V13–V16，启动日志里没有任何 WARN。
  - 在新版本上，用今天中午**旧版本自动生成的备份**（schema V10）从设置页恢复：先做了安全备份，再执行 V11–V16，恢复成功。新版本生成的备份格式和以前一样（SQL、图片和 manifest）。
  - **回退**：新版本写过的数据库，用旧版本的 jar 可以正常打开。Flyway 校验 16 个迁移都通过，不需要迁移；在新版本里改的密码，在旧版本里照样能登录，数据完整。
  - 强制结束进程（不正常关闭）后，新旧两个版本最后写入的数据都还在，包括"2.5 写入后被强制结束、再用 2.3 打开"的情况。
- **端到端**：临时服务（后端 18088，前端 15173）使用真实数据的副本，在界面上检查了以下流程，都正常：
  - 登录、列表；详情页的图片（走 cookie 认证的路径，验证了 Spring Security 7 下的行为）；编辑并保存。
  - 记一笔并上传照片；Cook Mode 翻步骤；统计页；购物清单添加一行；周计划添加一道菜。
  - 导入（粘贴 JSON → 预览 → 保存）；下载备份；从文件恢复。
  - 另外用接口确认了嵌套校验仍然有效：配料名为空、步骤为空、导入的标题为空都返回 400。
- 临时数据库、真实数据的副本、jar 和日志都已删除；验证期间没有动 5173/5174/8088 上的服务。

### 与设计不同或需要补充的地方

| 条目 | 实际做法 |
|---|---|
| §1 Flyway 警告 | **升级本身去不掉这个警告**。最新的 Flyway 12.11 也只验证过 H2 2.3.232，所以在 4.2 自带的 H2 2.5.252 上，警告只是换了措辞："Using H2 2.5.252 which is newer than the version Flyway has been verified with"。<br>把 H2 固定回 2.3.232 可以消除警告，但会失去丢数据问题的修复，不值得。现在的做法是：在 `application.yml` 里只把 `org.flywaydb.core.internal.database.base.Database` 这一个类的日志级别调到 ERROR，并写了注释说明原因。16 个迁移在 H2 2.5 上的执行都有集成测试覆盖。 |
| §2.4 Spring Data 4 | 设计里没有预料到的变化：`Specification.and(null)` 以前表示"不加这个条件"，现在会直接报错，导致 9 个搜索相关的用例失败。<br>`RecipeService` 改为先过滤掉为 null 的条件，再用 `Specification.allOf` 合并；"随便来一道"的排除条件也做了同样处理。`RecipeSpecifications` 的 8 个工厂方法不用改。 |
| §2.4 Jackson 3 | 除了换包名和 `JsonProcessingException` → `JacksonException`，还有两处行为差异需要处理：<br>1. Jackson 3 解析失败时抛的 `JacksonException` 是运行时异常，**不再是 `IOException`**。读 yt-dlp 输出（`SubtitleService`）、读备份 manifest（`BackupService`）、读 LLM 回复（`LlmClient`）原来靠 `catch (IOException)` 给出友好的提示，现在同时捕获 `JacksonException`。<br>2. 对对象或数组调用 `asString()`，以及对非数字调用 `asInt()`，现在会抛异常（Jackson 2 返回空字符串或 0）。导入时营养字段的警告信息改用 `asString("")`；LLM 返回的 token 数只用于写日志，遇到奇怪的值就跳过，不会让抽取失败。<br>其余改动按 Jackson 3 的命名做机械替换：`isTextual`/`asText` → `isString`/`asString`，`fieldNames()` → `propertyNames()`。 |
| 错误响应 | Spring Framework 7 的 `ProblemDetail` 不再输出默认的 `"type": "about:blank"`，也不再自动填 `instance`（请求路径）。按 RFC 9457，没有 `type` 就等同于 `about:blank`。前端只读 `detail`/`message`，所以保持 Spring 7 的默认行为，没有特意补回这两个字段。`title`、`status`、`detail` 都和以前一样。 |
| 步骤的配料顺序 | 步骤引用的配料是一个集合，数据库查询没有排序。实测旧版本里 20 个多配料的步骤只有 6 个碰巧按菜谱顺序，新版本是 5 个，两边都是随机的。<br>`StepResponse` 现在固定按配料在菜谱里的顺序（再按 id）返回。Cook Mode 的配料提示和导出的 HTML 是直接用这个数组顺序的，以后不会因为重新加载而变化。详情页的 `StepCard` 本来就自己排序，不受影响。 |
| 弃用的 API | 改用新名字：`HttpStatus.UNPROCESSABLE_ENTITY` → `UNPROCESSABLE_CONTENT`（422），`PAYLOAD_TOO_LARGE` → `CONTENT_TOO_LARGE`（413）。响应里的 `title` 由状态码决定，所以输出不变。<br>`org.springframework.lang.NonNull` → `org.jspecify.annotations.NonNull`。 |
| 校验注解 | Hibernate Validator 9 在**第一次请求时**才警告"`@Valid` 放在 List 上已弃用"，所以启动日志里看不到，是在端到端检查里发现的。`RecipeUpsertRequest` 的 `ingredients`、`steps` 和 `ImportCommitRequest` 的 `items` 改为 `List<@Valid …>`。嵌套校验仍然有效（见上面的验证）。 |
| 依赖 | `spring-boot-starter-web` → `spring-boot-starter-webmvc`；`flyway-core` → `spring-boot-starter-flyway`；测试依赖改为 `spring-boot-starter-webmvc-test`、`spring-boot-starter-data-jpa-test`、`spring-boot-starter-security-test`。<br>jjwt 升到 0.13.0，`jjwt-jackson` 在运行时带入 Jackson 2，应用代码的编译路径上只有 Jackson 3，不会误用。<br>`spring-boot-properties-migrator` 在实施中临时加过：没有报告改名的属性，已删除。`spring.jackson.use-jackson2-defaults` 已对照 4.2 的配置元数据确认存在、没有弃用。 |
| §3.3 升级说明 | 写进了项目 README 的"Upgrading to Spring Boot 4"一节，并加了一步"确认没有残留的 java 进程"。<br>原因：验证时我曾经在旧进程还没完全退出时就启动了另一个版本，两个进程通过 `AUTO_SERVER` 交接时丢了最后一次修改。按顺序操作时，复现了三次都没有问题。<br>`stop-*.cmd` 用 `Stop-Process -Force` 结束进程，但之后启动 Maven 要好几秒，正常使用碰不到这种情况。 |

### 留给后续的问题

- **分页 JSON 的警告**：启动后第一次请求列表时，Spring Data 会警告"直接序列化 `PageImpl` 不保证 JSON 结构稳定"。升级前就有这个警告，这次对比也确认结构没有变化。要消除它，需要换成 Spring Data 的 `PagedModel` 格式（`{content, page: {...}}`），前端也要一起改，适合单独做。
- **8088 上的服务还停在 V12**：取数据副本时发现，正在运行的服务是做菜记录那组（V13）之前启动的。下次重启时会一次性执行 V13–V16 和这次的升级，按 README 的升级步骤操作即可。
