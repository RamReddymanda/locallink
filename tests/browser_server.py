"""Disposable browser test server with the repository's fictional demo fixtures."""

from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from locallink import main
from locallink.config import Settings
from locallink.db import Base
from locallink.demo import DEMO_IDENTITIES, seed_public_demo
from locallink.manage import seed

if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        url = "sqlite:///" + str(Path(directory) / "browser.db")
        engine = create_engine(url)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            seed(db)
            seed_public_demo(
                db, {role: "fictional-browser-" + role for role in DEMO_IDENTITIES}
            )
        main.make_engine = lambda _: engine
        app = main.create_app(
            Settings(
                _env_file=None,
                database_url=url,
                secure_cookies=False,
                run_booking_expiry=False,
            )
        )
        uvicorn.run(app, host="127.0.0.1", port=8130, log_level="warning")
