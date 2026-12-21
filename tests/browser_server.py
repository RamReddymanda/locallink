"""Disposable browser test server with the repository's fictional demo fixtures."""

from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from locallink import main
from locallink.booking_models import ListingServiceArea, ServiceArea
from locallink.config import Settings
from locallink.db import Base
from locallink.demo import DEMO_IDENTITIES, seed_public_demo
from locallink.manage import seed
from locallink.models import Listing

if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        url = "sqlite:///" + str(Path(directory) / "browser.db")
        engine = create_engine(url)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            seed(db)
            area = ServiceArea(locality="Hanamkonda")
            db.add(area)
            db.commit()
            seed_public_demo(
                db, {role: "fictional-browser-" + role for role in DEMO_IDENTITIES}
            )
            tutor = db.scalars(
                select(Listing).where(Listing.status == "approved")
            ).one()
            tutor.base_area_id = area.id
            db.add(ListingServiceArea(listing_id=tutor.id, area_id=area.id))
            db.commit()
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
