# 生成 Android 签名用的 PKCS12 密钥库（不需要装 JDK）
#   python scripts/make-keystore.py [输出路径] [密码]
# 默认写到 android/keystore/teyvat-release.p12，密码 teyvatteam。
# 换签名会导致旧版本无法被覆盖安装，需要先卸载再装。
import sys
from datetime import datetime, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

out = Path(sys.argv[1] if len(sys.argv) > 1 else "android/keystore/teyvat-release.p12")
password = (sys.argv[2] if len(sys.argv) > 2 else "teyvatteam").encode()

key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Teyvat Team")])
cert = (
    x509.CertificateBuilder()
    .subject_name(name)
    .issuer_name(name)
    .public_key(key.public_key())
    .serial_number(x509.random_serial_number())
    .not_valid_before(datetime(2024, 1, 1, tzinfo=timezone.utc))
    .not_valid_after(datetime(2054, 1, 1, tzinfo=timezone.utc))
    .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
    .sign(key, hashes.SHA256())
)

blob = pkcs12.serialize_key_and_certificates(
    name=b"teyvat",
    key=key,
    cert=cert,
    cas=None,
    encryption_algorithm=serialization.BestAvailableEncryption(password),
)

out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(blob)
print(f"已生成 {out} ({len(blob)} bytes)")
