# どの筋肉を、どの部位（アプリの id）として出すか。体の右半分だけを作り、左は表示のときに鏡で写す
REGIONS = ['chest','delt_front','delt_side','delt_rear','lats','upper_back','biceps','triceps','forearm','abs','glutes','quads','hamstrings','calves']
NONE = 255

# FJ番号: (部位, 筋の流れの型, 引数, 細かさの倍率)
#   spindle … 紡錘形。中心線のまわりの角度で筋を流す
#   fan     … 1点 P に集まる扇形。P を通る軸 a のまわりの角度で筋を流す
#   sheet   … 胴を巻く板。斜めの平行線
PEC   = ('fan', dict(P=(-172, -84, 1236), a=(0.25, -1, 0.1)))
DELT  = ('fan', dict(P=(-214, -72, 1186), a=(0.32, 0, 1)))
MUSCLES = {
 'FJ1464': ('chest', *PEC, 1.5), 'FJ1447': ('chest', *PEC, 1.5), 'FJ1446': ('chest', *PEC, 1.3),
 'FJ1468': ('delt_front', *DELT, 1.6), 'FJ1467': ('delt_side', *DELT, 1.6), 'FJ1513': ('delt_rear', *DELT, 1.6),
 'FJ1520': ('upper_back', 'fan', dict(P=(-120, 0, 1335), a=(0, 1, 0)), 1.4),
 'FJ1521': ('upper_back', 'fan', dict(P=(-165, -60, 1330), a=(0.3, 1, 0.5)), 1.3),
 'FJ1554': ('upper_back', 'fan', dict(P=(-330, -60, 1345), a=(0, 1, 0.3)), 1.4),
 'FJ1536': ('upper_back', 'fan', dict(P=(-400, 0, 900), a=(0, 1, 0)), 1.0), 'FJ1537': ('upper_back', 'fan', dict(P=(-400, 0, 900), a=(0, 1, 0)), 1.0),
 'FJ1478': ('biceps', 'spindle', {}, 1.5), 'FJ1512': ('biceps', 'spindle', {}, 1.5), 'FJ1486': ('biceps', 'spindle', {}, 1.2),
 'FJ1477': ('triceps', 'spindle', {}, 1.5), 'FJ1479': ('triceps', 'spindle', {}, 1.5), 'FJ1480': ('triceps', 'spindle', {}, 1.2),
 'FJ1452': ('abs', 'sheet', {}, 1.5), 'FJ1448': ('abs', 'fan', dict(P=(0, -200, 5000), a=(0, 1, 0)), 1.0),
 'FJ1418': ('glutes', 'fan', dict(P=(-420, 0, 560), a=(0, 1, 0.1)), 1.4), 'FJ1419': ('glutes', 'fan', dict(P=(-165, -60, 830), a=(1, -0.6, 0)), 1.3), 'FJ1420': ('glutes', 'fan', dict(P=(-165, -60, 830), a=(1, -0.6, 0)), 1.0),
 'FJ1433': ('quads', 'spindle', {}, 1.3), 'FJ1441': ('quads', 'spindle', {}, 1.0), 'FJ1442': ('quads', 'spindle', {}, 1.3), 'FJ1443': ('quads', 'spindle', {}, 1.3),
 'FJ1395': ('hamstrings', 'spindle', {}, 1.3), 'FJ1444': ('hamstrings', 'spindle', {}, 1.2), 'FJ1435': ('hamstrings', 'spindle', {}, 1.3), 'FJ1436': ('hamstrings', 'spindle', {}, 1.3),
 'FJ1394': ('calves', 'spindle', {}, 1.4), 'FJ1397': ('calves', 'spindle', {}, 1.4), 'FJ1437': ('calves', 'spindle', {}, 1.2),
}
for k in 'FJ1487 FJ1489 FJ1490 FJ1491 FJ1492 FJ1472 FJ1517 FJ1473 FJ1518 FJ1474 FJ1516 FJ1475 FJ1499 FJ1496 FJ1497 FJ1498 FJ1502 FJ1484 FJ1494 FJ1495 FJ1493 FJ1505'.split():
    MUSCLES[k] = ('forearm', 'spindle', {}, 1.3)
# 地の筋肉（光らせない）
for k in 'FJ1595 FJ1401 FJ1402 FJ1403 FJ1404 FJ1421 FJ1427 FJ1422 FJ1431 FJ1434 FJ1438 FJ1439 FJ1406 FJ1408 FJ1409 FJ1410 FJ1411 FJ1414 FJ1415 FJ1440 FJ1430 FJ1429 FJ1485 FJ1507 FJ1508 FJ1488 FJ1545 FJ1546 FJ1532 FJ1538 FJ1592 FJ1593 FJ1594 FJ1596 FJ1597 FJ1586 FJ1456 FJ1504 FJ1460 FJ1405'.split():
    MUSCLES[k] = (None, 'spindle', {}, 1.0)
MUSCLES['FJ1500'] = (None, 'fan', dict(P=(-175, -50, 1300), a=(0, 1, 0)), 1.1)
MUSCLES['FJ1506'] = (None, 'fan', dict(P=(-300, -50, 1330), a=(0, 1, 0)), 0.8)
MUSCLES['FJ1459'] = (None, 'fan', dict(P=(-60, 60, 1230), a=(1, 0.3, 0)), 1.2)
# 芯（筋膜のような下地）を作るためだけに使う、深い筋肉
CORE_ONLY = 'FJ1526 FJ1527 FJ1528 FJ1533 FJ1534 FJ1535 FJ1539 FJ1540 FJ1541 FJ1542 FJ1451 FJ1455 FJ1423 FJ1428 FJ1432 FJ1425 FJ1426 FJ1503'.split()
# 手の中の筋肉。フォーム用の体だけに足す（甲の骨の間・親指と小指のふくらみ）
HAND = 'FJ1509 FJ1466 FJ1470 FJ1482 FJ1483 FJ1514 FJ1515 FJ1481 FJ1501'.split()
# 広背筋の下地になる、胴だけの筋肉（腕を入れない）
TORSO = 'FJ1452 FJ1459 FJ1500 FJ1507 FJ1508 FJ1504 FJ1419 FJ1536 FJ1537'.split() + 'FJ1526 FJ1527 FJ1528 FJ1535 FJ1540 FJ1541 FJ1542 FJ1451 FJ1455'.split()
