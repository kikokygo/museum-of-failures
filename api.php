<?php
/**
 * 失败博物馆 API
 * 部署：上传到宝塔网站目录，修改下方数据库配置即可
 */
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit(0);

// ========== 数据库配置（改成你自己的） ==========
$DB_HOST = '127.0.0.1';
$DB_PORT = 3306;
$DB_NAME = 'museum_of_failures';
$DB_USER = 'root';
$DB_PASS = 'your_password_here';
// =============================================

try {
    $pdo = new PDO("mysql:host=$DB_HOST;port=$DB_PORT;dbname=$DB_NAME;charset=utf8mb4", $DB_USER, $DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => '数据库连接失败']);
    exit;
}

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

// 获取 JSON 请求体
$body = json_decode(file_get_contents('php://input'), true) ?: [];

try {
    switch ($action) {

        // ========== 获取展品列表 ==========
        case 'list':
            $page = max(1, intval($_GET['page'] ?? 1));
            $perPage = min(50, max(1, intval($_GET['per_page'] ?? 9)));
            $offset = ($page - 1) * $perPage;
            $category = $_GET['category'] ?? '';
            $stage = $_GET['stage'] ?? '';
            $search = $_GET['search'] ?? '';
            $sort = $_GET['sort'] ?? 'newest';

            $where = [];
            $params = [];
            if ($category) { $where[] = 'category = ?'; $params[] = $category; }
            if ($stage) { $where[] = 'stage = ?'; $params[] = $stage; }
            if ($search) { $where[] = '(project LIKE ? OR summary LIKE ? OR category LIKE ? OR goal LIKE ? OR lesson LIKE ?)'; $s = "%$search%"; array_push($params, $s, $s, $s, $s, $s); }

            $orderMap = [
                'newest' => 'ts DESC',
                'reads' => 'reads DESC',
                'saves' => 'save_count DESC',
                'hot' => '(votes + reads) DESC',
            ];
            $order = $orderMap[$sort] ?? 'ts DESC';

            $sql = 'SELECT * FROM exhibits';
            if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
            $sql .= " ORDER BY $order LIMIT $perPage OFFSET $offset";

            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $items = $stmt->fetchAll();

            // 总数
            $countSql = 'SELECT COUNT(*) as total FROM exhibits';
            if ($where) $countSql .= ' WHERE ' . implode(' AND ', $where);
            $countStmt = $pdo->prepare($countSql);
            $countStmt->execute($params);
            $total = $countStmt->fetch()['total'];

            // 处理 JSON 字段
            foreach ($items as &$item) {
                $item['id'] = intval($item['id']);
                $item['ts'] = intval($item['ts']);
                $item['votes'] = intval($item['votes']);
                $item['reads'] = intval($item['reads']);
                $item['save_count'] = intval($item['save_count']);
                $item['comments'] = json_decode($item['comments'] ?? '[]', true) ?: [];
                $item['followups'] = json_decode($item['followups'] ?? '[]', true) ?: [];
                $item['files'] = json_decode($item['files'] ?? '[]', true) ?: [];
                // 兼容旧字段名
                $item['_id'] = strval($item['id']);
                // input_text → input
                if (isset($item['input_text'])) { $item['input'] = $item['input_text']; }
                if (isset($item['result_text'])) { $item['result'] = $item['result_text']; }
            }

            echo json_encode(['items' => $items, 'total' => intval($total), 'page' => $page, 'per_page' => $perPage]);
            break;

        // ========== 获取单个展品 ==========
        case 'detail':
            $id = intval($_GET['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT * FROM exhibits WHERE id = ?');
            $stmt->execute([$id]);
            $item = $stmt->fetch();
            if (!$item) { echo json_encode(['error' => '展品不存在']); break; }
            $item['id'] = intval($item['id']);
            $item['ts'] = intval($item['ts']);
            $item['votes'] = intval($item['votes']);
            $item['reads'] = intval($item['reads']);
            $item['save_count'] = intval($item['save_count']);
            $item['comments'] = json_decode($item['comments'] ?? '[]', true) ?: [];
            $item['followups'] = json_decode($item['followups'] ?? '[]', true) ?: [];
            $item['files'] = json_decode($item['files'] ?? '[]', true) ?: [];
            $item['_id'] = strval($item['id']);
            if (isset($item['input_text'])) { $item['input'] = $item['input_text']; }
            if (isset($item['result_text'])) { $item['result'] = $item['result_text']; }
            echo json_encode($item);
            break;

        // ========== 创建展品 ==========
        case 'create':
            if ($method !== 'POST') { http_response_code(405); echo json_encode(['error' => 'POST only']); break; }
            $data = $body;
            $stmt = $pdo->prepare('INSERT INTO exhibits (ts, identity, pseudonym, project, category, stage, summary, goal, input_text, result_text, mistake, lesson, votes, reads, save_count, comments, followups, files) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, "[]", "[]", "[]")');
            $stmt->execute([
                $data['ts'] ?? (time() * 1000),
                $data['identity'] ?? 'anonymous',
                $data['pseudonym'] ?? '',
                $data['project'] ?? '',
                $data['category'] ?? '',
                $data['stage'] ?? '',
                $data['summary'] ?? '',
                $data['goal'] ?? '',
                $data['input'] ?? '',
                $data['result'] ?? '',
                $data['mistake'] ?? '',
                $data['lesson'] ?? '',
            ]);
            $id = $pdo->lastInsertId();

            // 如果有文件，更新
            if (!empty($data['files'])) {
                $stmt = $pdo->prepare('UPDATE exhibits SET files = ? WHERE id = ?');
                $stmt->execute([json_encode($data['files'], JSON_UNESCAPED_UNICODE), $id]);
            }

            echo json_encode(['ok' => true, 'id' => $id]);
            break;

        // ========== 更新展品 ==========
        case 'update':
            if ($method !== 'POST') { http_response_code(405); echo json_encode(['error' => 'POST only']); break; }
            $id = intval($body['id'] ?? 0);
            if (!$id) { echo json_encode(['error' => '缺少 id']); break; }

            $allowed = ['votes', 'reads', 'save_count', 'comments', 'followups', 'project', 'category', 'stage', 'summary', 'goal', 'input_text', 'result_text', 'mistake', 'lesson'];
            $sets = [];
            $params = [];
            foreach ($allowed as $field) {
                if (array_key_exists($field, $body)) {
                    if (in_array($field, ['comments', 'followups'])) {
                        $sets[] = "$field = ?";
                        $params[] = json_encode($body[$field], JSON_UNESCAPED_UNICODE);
                    } else {
                        $sets[] = "$field = ?";
                        $params[] = $body[$field];
                    }
                }
            }
            // 兼容 input/result 字段名
            if (array_key_exists('input', $body)) { $sets[] = 'input_text = ?'; $params[] = $body['input']; }
            if (array_key_exists('result', $body)) { $sets[] = 'result_text = ?'; $params[] = $body['result']; }

            if (empty($sets)) { echo json_encode(['ok' => true, 'message' => 'nothing to update']); break; }

            $params[] = $id;
            $stmt = $pdo->prepare('UPDATE exhibits SET ' . implode(', ', $sets) . ' WHERE id = ?');
            $stmt->execute($params);
            echo json_encode(['ok' => true]);
            break;

        // ========== 获取统计 ==========
        case 'stats':
            $stmt = $pdo->query('SELECT stat_key, stat_value FROM stats');
            $rows = $stmt->fetchAll();
            $stats = ['reads' => 0, 'saves' => 0, 'visitors' => 0];
            foreach ($rows as $row) {
                $stats[$row['stat_key']] = intval($row['stat_value']);
            }
            // 展品总数
            $stmt = $pdo->query('SELECT COUNT(*) as total FROM exhibits');
            $stats['total'] = intval($stmt->fetch()['total']);
            echo json_encode($stats);
            break;

        // ========== 递增统计 ==========
        case 'inc_stat':
            if ($method !== 'POST') { http_response_code(405); echo json_encode(['error' => 'POST only']); break; }
            $key = $body['key'] ?? '';
            if (!$key) { echo json_encode(['error' => '缺少 key']); break; }
            $stmt = $pdo->prepare('INSERT INTO stats (stat_key, stat_value) VALUES (?, 1) ON DUPLICATE KEY UPDATE stat_value = stat_value + 1');
            $stmt->execute([$key]);
            echo json_encode(['ok' => true]);
            break;

        // ========== 重置所有数据 ==========
        case 'reset':
            if ($method !== 'POST') { http_response_code(405); echo json_encode(['error' => 'POST only']); break; }
            $token = $body['token'] ?? '';
            if ($token !== 'museum_reset_2024') { echo json_encode(['error' => '无效的 token']); break; }
            $pdo->exec('TRUNCATE TABLE exhibits');
            $pdo->exec('UPDATE stats SET stat_value = 0');
            echo json_encode(['ok' => true, 'message' => '所有数据已重置']);
            break;

        default:
            http_response_code(400);
            echo json_encode(['error' => '未知操作', 'available' => ['list', 'detail', 'create', 'update', 'stats', 'inc_stat', 'reset']]);
    }
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => '服务器错误: ' . $e->getMessage()]);
}
