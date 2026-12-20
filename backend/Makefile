# SAM runs make from a copy of CodeUri. Ship only runtime sources and fixtures.
build-PreviewFunction build-IngestForecastFunction build-EvaluateNightFunction build-VoiceFunction:
	mkdir -p "$(ARTIFACTS_DIR)/lambdas" "$(ARTIFACTS_DIR)/pehle_engine" "$(ARTIFACTS_DIR)/data"
	cp lambdas/*.py "$(ARTIFACTS_DIR)/lambdas/"
	cp src/pehle_engine/*.py "$(ARTIFACTS_DIR)/pehle_engine/"
	cp data/*.json "$(ARTIFACTS_DIR)/data/"

# The hosted demo also needs the replay router that local_demo.py serves (Moto is not shipped).
build-HostedFunction:
	mkdir -p "$(ARTIFACTS_DIR)/lambdas" "$(ARTIFACTS_DIR)/pehle_engine" "$(ARTIFACTS_DIR)/data"
	cp lambdas/*.py "$(ARTIFACTS_DIR)/lambdas/"
	cp src/pehle_engine/*.py "$(ARTIFACTS_DIR)/pehle_engine/"
	cp data/*.json "$(ARTIFACTS_DIR)/data/"
	cp hosted_app.py local_demo.py local_api.py replay.py aws_trace.py plant_check.py "$(ARTIFACTS_DIR)/"
	mkdir -p "$(ARTIFACTS_DIR)/live"
	cp live/*.py "$(ARTIFACTS_DIR)/live/"
